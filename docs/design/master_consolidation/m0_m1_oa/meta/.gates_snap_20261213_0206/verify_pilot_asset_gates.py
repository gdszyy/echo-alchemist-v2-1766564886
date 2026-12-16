"""Offline checks on the exact vertex buffers and sampled UVs loaded in Chrome."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from pilot_material_limits import run_limits
from pilot_source_audit import audit, DENIED


ASSETS = Path(__file__).resolve().parents[1] / "assets"
SOURCES = {"implicit_sdf_3d", "authored_solid_3d"}
MATERIAL_ZONES = {0: "calcium", 2: "brass", 3: "wet_tissue", 4: "ceramic", 5: "active_crystal",
                  19: "vein_skin", 20: "tendon_gum"}
POWERED_ZONES = {"c_crown_sdf": 5, "c_crown_craft": 5, "e_core": 17}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def rejected(test, expected):
    try:
        test()
    except ValueError as error:
        require(expected in str(error), f"negative failed for wrong reason: {error}")
        return str(error)
    raise ValueError(f"negative accepted: {expected}")


def geometry(name, vertices, source):
    require(source["method"] in SOURCES and not source["source_images"], f"{name}: not from a 3-D source")
    require(bool(source["generator"]), f"{name}: missing 3-D generator")
    xyz = vertices[:, :3]
    spans = np.ptp(xyz, axis=0)
    levels = [len(np.unique(np.round(xyz[:, axis], 3))) for axis in range(3)]
    require(min(spans) >= 1 and min(spans) / max(spans) >= .055 and min(levels) > 2,
            f"{name}: thin/two-plane extrusion")
    tris = xyz.reshape(-1, 3, 3)
    normals = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    magnitudes = np.linalg.norm(normals, axis=1)
    require(np.all(magnitudes > 1e-6), f"{name}: degenerate triangle")
    normals /= magnitudes[:, None]
    per_axis = np.abs(normals).max(axis=0)
    require(np.all(per_axis > .30), f"{name}: missing genuine side/back facets")
    return {"spanXYZ": spans.tolist(), "coordinateLevelsXYZ": levels, "triangles": len(tris), "generator": source["generator"]}


def atlas_charts(meshes, textures):
    normals, roughness, metallic, ao, emissive, zones = [], [], [], [], [], []
    for name, vertices in meshes.items():
        tris = vertices.reshape(-1, 3, 14)
        uv = tris[:, :, 10:12].mean(axis=1)
        height, width = textures["roughness"].shape
        x, y = (uv[:, 0]*width).astype(int), ((1-uv[:, 1])*height).astype(int)
        zones.extend(tris[:, 0, 13].astype(int))
        normals.extend(textures["normal"][y, x])
        roughness.extend(textures["roughness"][y, x])
        metallic.extend(textures["metallic"][y, x])
        ao.extend(textures["ao"][y, x])
        e = textures["emissive"][y, x].max(axis=1)
        if np.any(e > 0):
            require(name in POWERED_ZONES, f"emissive source escaped its powered part: {name}")
            require(np.all(tris[e > 0, 0, 13] == POWERED_ZONES[name]), f"dead material emits: {name}")
        emissive.extend(e)
    return tuple(np.asarray(values) for values in (normals, roughness, metallic, ao, emissive, zones))


def texture_detail(meshes, textures):
    """Read distinct interior locations per UV triangle, never its gutter."""
    normal_rows, rough_rows, ao_rows, zones, metallic_rows, albedo_rows = [], [], [], [], [], []
    barycentric = np.array([[.54, .23, .23], [.23, .54, .23], [.23, .23, .54],
                            [.40, .39, .21], [.18, .40, .42], [.41, .18, .41],
                            [.65, .17, .18], [.17, .65, .18], [.18, .17, .65]])
    height, width = textures["roughness"].shape
    for vertices in meshes.values():
        tris = vertices.reshape(-1, 3, 14)
        uv = np.einsum("sc,tcj->tsj", barycentric, tris[:, :, 10:12])
        x, y = (uv[..., 0]*width).astype(int), ((1-uv[..., 1])*height).astype(int)
        zones.extend(tris[:, 0, 13].astype(int))
        normal_rows.extend(textures["normal"][y, x])
        rough_rows.extend(textures["roughness"][y, x])
        ao_rows.extend(textures["ao"][y, x])
        metallic_rows.extend(textures["metallic"][y, x])
        albedo_rows.extend(textures["albedo"][y, x])
    return tuple(np.asarray(values) for values in (normal_rows, rough_rows, ao_rows, zones, metallic_rows, albedo_rows))


def test_detail(samples):
    normal, roughness, ao, zones = samples[:4]
    normal_range = np.ptp(normal, axis=1).max(axis=1)
    rough_range = np.ptp(roughness, axis=1)
    ao_range = np.ptp(ao, axis=1)
    percentages = {name: float(np.mean(varies)) for name, varies in [
        ("normal", normal_range >= 2), ("roughness", rough_range >= 2), ("ao", ao_range >= 8)]}
    require(percentages["normal"] > .60 and percentages["roughness"] > .35 and percentages["ao"] > .12,
            f"flat UV triangles: {percentages}")
    wet = {}
    for code, label in [(3, "softLip"), (10, "innerWall")]:
        samples = roughness[zones == code]
        require(samples.size and samples.min() >= round(.16*255) and samples.max() <= round(.30*255),
                f"{label}: wet mouth roughness outside .16–.30")
        wet[label] = [int(samples.min()), int(samples.max())]
    by_zone = {}
    for code, name in MATERIAL_ZONES.items():
        mask = zones == code
        by_zone[name] = {"normalVaried": float(np.mean(normal_range[mask] >= 2)),
                         "roughnessVaried": float(np.mean(rough_range[mask] >= 2)),
                         "aoVaried": float(np.mean(ao_range[mask] >= 8))}
    return {"triangleFractions": percentages, "materials": by_zone, "wetRoughness8bit": wet}


def texture_band(samples, label, limits):
    low, high = (round(value * 255) for value in limits)
    require(samples.size > 0, f"{label}: no UV samples")
    observed = [int(samples.min()), int(samples.max())]
    require(observed[0] >= low and observed[1] <= high,
            f"{label}: sampled range {observed}, expected [{low}, {high}]")
    return observed


def b_roots_on_wet_bed(tissue, sockets, bore_root):
    """Use a real triangle under each buried socket, not just matching material IDs."""
    left_bottom, right_bottom = [np.unique(sockets[side].reshape(-1, 3), axis=0)
                                 for side in (slice(None, len(sockets)//2), slice(len(sockets)//2, None))]
    touches = []
    for feet in (left_bottom, right_bottom):
        feet = feet[feet[:, 2] < bore_root]
        witnesses = np.zeros(len(feet), dtype=bool)
        for face in tissue:
            first, second = face[1] - face[0], face[2] - face[0]
            uv = np.linalg.solve(np.column_stack((first[:2], second[:2])), (feet[:, :2] - face[0, :2]).T).T
            inside = np.all(uv >= -1e-5, axis=1) & (uv.sum(axis=1) <= 1 + 1e-5)
            z = face[0, 2] + uv @ [first[2], second[2]]
            witnesses |= inside & (z > feet[:, 2] + .02)
        touches.append(int(witnesses.sum()))
    require(min(touches) > 0, "b_host: wet bed does not physically meet both socket feet")
    return touches


def host_bed_material(host_vertices, textures, manifest):
    """Count living charts on the real inner shell, never on sockets or the lid."""
    triangles = host_vertices.reshape(-1, 3, 14)
    groups = manifest["parts"]["b_host"]["submeshes"]
    body, sockets = groups["host_shell"], groups["keyed_sockets"]
    boundary = sockets["first_triangle"]
    socket_end = boundary + sockets["triangle_count"]
    require(body["first_triangle"] == 0 and body["triangle_count"] == boundary and
            0 < boundary < socket_end < len(triangles), "b_host: invalid shell/socket triangle ranges")
    bore_root = manifest["interfaces"]["b_lips"]["root_z"]
    socket_mesh = triangles[boundary:socket_end, :, :3]
    require(len(socket_mesh) % 2 == 0 and np.all(socket_mesh[:, :, 2] >= bore_root - 1),
            "b_host: socket range includes lower shell geometry")
    tissue = triangles[:boundary]
    tissue = tissue[np.all(tissue[:, :, 13] == 3, axis=1)]
    require(len(tissue) > 0, "b_host: no independent non-socket wet tissue")
    require(np.all(tissue[:, :, 2] < bore_root) and np.all(tissue[:, :, 12] == 1),
            "b_host: wet bed lies inside the socket volume or uses an attachment bone")
    xyz = tissue[:, :, :3]
    area = .5 * np.linalg.norm(np.cross(xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0]), axis=1)
    require(np.all(area > 0) and np.ptp(xyz[:, :, 0]) > 8 and np.ptp(xyz[:, :, 2]) > .2,
            "b_host: wet bed does not have its own spanning 3-D surface")
    root_contacts = b_roots_on_wet_bed(xyz, socket_mesh, bore_root)
    normal, rough, _, _, _, _ = texture_detail({"b_host": tissue.reshape(-1, 14)}, textures)
    variation = float(np.mean(np.ptp(normal, axis=1).max(axis=1) >= 3))
    require(variation > .35, "b_host: independent wet bed normals are flat")
    return {"chartCount": len(tissue), "shellFaces": boundary, "excludedSocketFaces": socket_end - boundary,
            "roughness8bit": texture_band(rough, "hostWetTissue", (.173, .298)),
            "foldNormalVariation": variation, "areaInSquareLogicalPixels": float(area.sum()),
            "reliefLogicalPixels": float(np.ptp(xyz[:, :, 2])), "socketFootContactVertices": root_contacts}


def material_prescription(meshes, textures, manifest):
    groups = [
        ("brassClasp", ("a_strap",), (2,), (.16, .28), (.92, 1.0)),
        ("wideIntake", ("b_in",), (3, 10), (.16, .30), None),
        ("narrowReturn", ("b_out",), (3, 10), (.16, .30), None),
        ("dryShell", ("b_lid", "b_host"), (0,), (.65, .85), None),
        ("mineralShoulder", ("c_core",), (6,), (.68, .88), None),
    ]
    measured = {}
    for label, parts, material_ids, r_limits, m_limits in groups:
        normal, rough, _, zones, metal, albedo = texture_detail({name: meshes[name] for name in parts}, textures)
        mask = np.isin(zones, material_ids)
        region = rough[mask]
        read = {"chartCount": int(mask.sum()), "roughness8bit": texture_band(region, label, r_limits)}
        if m_limits:
            read["metallic8bit"] = texture_band(metal[mask], label, m_limits)
        if label in ("wideIntake", "narrowReturn"):
            delta = np.ptp(normal[mask], axis=1).max(axis=1)
            read["foldNormalVariation"] = float(np.mean(delta >= 3))
            require(read["foldNormalVariation"] > .35, f"{label}: wet tissue normals are flat")
        if label in ("wideIntake", "narrowReturn"):
            lining = albedo[zones == 10][:, :, :3].reshape(-1, 3)
            require(lining.size, f"{label}: inner lip lining missing")
            red, green, blue = np.median(lining, axis=0)
            require(red >= 36 and green >= 16 and red - blue >= 12,
                    f"{label}: expected a warm fleshy lining, got RGB {red:.1f}/{green:.1f}/{blue:.1f}")
            read["lumenAlbedoMedian8bit"] = [float(red), float(green), float(blue)]
        if label == "mineralShoulder":
            require(mask.all(), "C shoulder still has non-rock faces")
            read["variedCharts"] = float(np.mean(np.ptp(region, axis=1) >= 6))
            require(np.ptp(region) >= 24 and read["variedCharts"] > .40, "flat roughness on C mineral shoulder")
            read["plasticNegative"] = rejected(
                lambda: texture_band(np.full_like(region, round(.42 * 255)), label, r_limits), label)
        measured[label] = read
    file = manifest.get('assembly_files', {}).get('pilot_filter_lips', 'pilot_filter_lips.assembly.json')
    assembly = json.loads((ASSETS / file).read_text(encoding="utf-8"))
    zone_id = manifest["zone_bindings"]["b_host"]["3"]
    zone = next((zone for zone in assembly["contract"]["layer4_material"]["zones"]
                 if zone["zone_id"] == zone_id), None)
    require(zone and zone["part_id"] == "b_host" and zone["source_category"] == "living_parasite",
            f"b_host: wet bed has no living_parasite binding ({zone_id})")
    host = meshes["b_host"]
    measured["hostWetTissue"] = {**host_bed_material(host, textures, manifest), "zoneId": zone_id}
    socket_only = host.copy()
    start = manifest["parts"]["b_host"]["submeshes"]["keyed_sockets"]["first_triangle"]
    socket_only[:start*3, 13] = 0
    measured["hostWetTissue"]["socketOnlyNegative"] = rejected(
        lambda: host_bed_material(socket_only, textures, manifest), "no independent non-socket wet tissue")
    flat_normal = np.empty_like(textures["normal"])
    flat_normal[:] = [128, 128, 255]
    measured["hostWetTissue"]["flatNormalNegative"] = rejected(
        lambda: host_bed_material(host, {**textures, "normal": flat_normal}, manifest), "wet bed normals are flat")
    return measured


def ray_coverage(stats):
    samples = stats["occupied_texels"]
    closest = stats.get("closest_high_fallbacks", 0)
    require(samples > 250 * stats["faces"] and stats["cage_rays"] == samples and
            stats["high_cage_hits"] + closest == samples and stats["ao_rays"] == samples * 6 and
            stats["ao_occluded_rays"] > 0, "high-mesh normal/AO sampling does not cover all occupied atlas texels")
    return {"occupiedTexels": samples, "cageHits": stats["high_cage_hits"], "closestHighFallbacks": closest,
            "aoRays": stats["ao_rays"], "aoOccludedRays": stats["ao_occluded_rays"]}


def legacy_assets(manifest, textures):
    source = ASSETS.parent / "verify/stage2_round6_assets.json"
    receipt = json.loads(source.read_text(encoding="utf8"))
    for name, expected in receipt["hashes"].items():
        digest = hashlib.sha256((ASSETS.parent / name).read_bytes()).hexdigest()
        require(digest == expected, f"Round 6 regression: {name}")
    craft = manifest.get('craft_revision')
    active_matches = 0
    for name, descriptor in receipt["legacyTextureRefs"].items():
        base = np.asarray(Image.open(ASSETS / descriptor["file"]))
        live = textures[name][:, :base.shape[1]]
        if base.ndim == 3 and base.shape[2] == 3 and live.shape[2] == 4:
            require(np.all(live[:, :, 3] == 255), f"Round 6 opacity changed in runtime atlas: {name}")
            live = live[:, :, :3]
        if craft:
            with Image.open(ASSETS/f'{name}_stage2.png') as prior:
                require(np.array_equal(np.asarray(prior)[:,base.shape[1]:], textures[name][:,base.shape[1]:]),
                        f'D/E runtime channels changed: {name}')
            require(not np.array_equal(base,live), f'v3.5 material did not reach the active A/B/C atlas: {name}')
        else:
            require(np.array_equal(base, live), f"Round 6 changed in runtime atlas: {name}")
        active_matches += 1
    # The living skin has its own code. Preserve the old ecological zone identity.
    expected = {name:dict(binding) for name,binding in receipt["legacyZoneBindings"].items()}
    expected["c_tail"]["19"] = expected["c_tail"].pop("5")
    expected["a_tiles"]["20"] = "a_tiles_tendon_gum"
    require(all(manifest["zone_bindings"].get(name) == bindings
                for name, bindings in expected.items()), "Round 6 ecological binding changed")
    return {"verifiedFiles": len(receipt["hashes"]), "activeAtlasMatches": active_matches,
            "activeAtlasSide": "unchanged D/E" if craft else "unchanged A/B/C",
            "acceptedRun": receipt["acceptedRun"]}


def craft_assets(manifest):
    craft = manifest.get('craft_revision')
    if not craft:
        return {}
    require(craft['id']=='pilot-v3.5' and craft.get('gate_revision')=='3.6-step1'
            and not craft.get('art_sources'), 'non-procedural material input')
    require(manifest['materials']['19']['name']=='vein_skin' and
            manifest['materials']['5']['name']=='crystal', 'tail and crown are not separate')
    assembly = json.loads((ASSETS/manifest['assembly_files']['pilot_reef_clasp']).read_text(encoding='utf8'))
    zones = assembly['contract']['layer4_material']['zones']
    for part,code,recipe,mask in [('a_tiles','20','tendon_gum','shear_band'),
                                  ('a_tiles','0','shell_lime','shell_lime'),
                                  ('a_core','3','sea_flesh','sea_flesh')]:
        bound = [z for z in zones if z['zone_id']==manifest['zone_bindings'][part][code]]
        require(len(bound)==1 and bound[0]['part_id']==part and
                bound[0]['material_recipe_id']=='recipe/'+recipe and
                bound[0]['seam_geometry_or_mask_id']==f'seam/{part}/{mask}' and
                bound[0]['pbr']['emissive']['intensity']==0, f'{part}/{code}: invalid compiled zone')
    require(len(manifest['plinths'])==9, 'missing one of nine physical decks')
    reads = {}
    for style, maps in manifest['plinth_materials'].items():
        data = {channel: np.asarray(Image.open(ASSETS/name)) for channel,name in maps.items()}
        require(all(array.shape[:2]==(256,256) and np.array_equal(array[0],array[-1])
                    and np.array_equal(array[:,0],array[:,-1]) for array in data.values()),
                f'non-seamless deck maps: {style}')
        normal = data['normal'].reshape(-1,3).astype(np.float32)/255*2-1
        relief = np.linalg.norm(normal[:,:2],axis=1)
        intensity = float(np.quantile(relief,.90))
        require(intensity>.24 and np.ptp(data['ao'])>=40 and np.ptp(data['roughness'])>=18,
                f'no structured bevels, cavities or roughness on {style}')
        reads[style] = {'normalGain':craft['plinth_normal_gain'][style], 'lateralNormalP90':intensity,
                        'aoRange':[int(data['ao'].min()),int(data['ao'].max())]}
    counts = manifest['assembly_triangle_counts']
    require(all(350<=count<=750 for count in counts.values()), 'triangle contract outside 350–750')
    return {'plinths':reads,'triangles':counts,'masterCount':0}


def stage2_materials(meshes, textures, manifest):
    scope = {
        "D": ("d_core", "d_frost_shell", "d_ice_lens", "d_heat_sac"),
        "E": ("e_core", "e_iron_plate", "e_tuner", "e_vein"),
    }
    required_zones = {"D": {11, 12, 14, 15}, "E": {13, 16, 17, 18}}
    observed = {}
    for name, parts in scope.items():
        body = {part: meshes[part] for part in parts}
        triangles = sum(len(data) // 3 for data in body.values())
        require(350 <= triangles <= 750, f"{name}: {triangles} triangles including joins")
        normal, rough, ao, zones, metal, albedo = texture_detail(body, textures)
        require(required_zones[name] <= set(zones), f"{name}: missing rendered material chart")
        reads = {}
        for zone in sorted(required_zones[name]):
            mask = zones == zone
            response = {
                "charts": int(mask.sum()),
                "roughness8bit": [int(rough[mask].min()), int(rough[mask].max())],
                "metallic8bit": [int(metal[mask].min()), int(metal[mask].max())],
                "ao8bit": [int(ao[mask].min()), int(ao[mask].max())],
                "normalVaried": float(np.mean(np.ptp(normal[mask], axis=1).max(axis=1) >= 2)),
            }
            require(response["ao8bit"][0] < response["ao8bit"][1] and response["normalVaried"] > .15,
                    f"{name} zone {zone}: no per-texel normal or AO detail")
            reads[str(zone)] = response
        _, _, _, _, emission, codes = atlas_charts(body, textures)
        if name == "D":
            texture_band(rough[zones == 11], "dry frost shell", (.65, .88))
            heat = np.median(albedo[zones == 15][:, :, :3].reshape(-1, 3), axis=0)
            require(heat[0] > heat[2] + 8 and not np.any(emission), "D heat sac is not warm non-emissive matter")
        else:
            require(np.count_nonzero(emission) > 0 and np.all(codes[emission > 0] == 17),
                    "E emissive samples not confined to the exposed root window")
            require(np.median(metal[np.isin(zones, (13, 16))]) > np.median(metal[zones == 18]) + 35,
                    "E metal fasteners and root do not have separate metallic channels")
        for part in parts:
            require(manifest["parts"][part]["high_triangles"] > manifest["parts"][part]["triangle_count"],
                    f"{part}: no detailed high source")
        observed[name] = {"triangles": triangles, "emittingCharts": int(np.count_nonzero(emission)), "zones": reads}
    return observed


def variation_texels(manifest, textures):
    desc = manifest["seed_variants"]
    mask = np.asarray(Image.open(ASSETS / manifest["auxiliary_masks"]["texture/seed_variation_mask"]["file"]).convert("L")) > 0
    counts = {}
    for name, entry in desc["textures"].items():
        original = textures[name]
        alternate = np.asarray(Image.open(ASSETS / entry["file"]))
        require(alternate.shape == original.shape, f"{name}: seed atlas ABI changed")
        delta = alternate != original
        if delta.ndim == 3:
            delta = delta.any(axis=2)
        require(np.any(delta) and not np.any(delta & ~mask), f"{name}: seed delta escapes reserved detail region or does not render")
        counts[name] = int(delta.sum())
    return {"maskTexels": int(mask.sum()), "changedTexels": counts}


def pbr(charts):
    normal, rough, metal, ao, emission, zones = charts
    require(normal.ndim == 2 and normal.shape[1] == 3, "not an XYZ normal atlas")
    vector = normal.astype(float) / 255 * 2 - 1
    gray = np.all(normal[:, :1] == normal, axis=1)
    require(not np.any(gray) and np.max(np.abs(np.linalg.norm(vector, axis=1) - 1)) < .014 and
            np.percentile(np.linalg.norm(vector[:, :2], axis=1), 90) > .15, "grayscale/invalid tangent normals")
    require(len(np.unique(rough)) >= 5 and len(np.unique(metal)) >= 4 and
            np.median(metal[zones == 2]) > 200 and np.median(metal[zones == 3]) < 15 and
            np.median(rough[zones == 0]) - np.median(rough[zones == 3]) > 75, "uniform or unseparated roughness/metallic")
    require(len(np.unique(ao)) >= 5, "AO has no geometry-driven variation")
    require(np.count_nonzero(emission) > 0, "no baked live-crystal emissive texels")
    reads = {}
    for zone, name in MATERIAL_ZONES.items():
        mask = zones == zone
        require(np.count_nonzero(mask) >= 8 and len(np.unique(ao[mask])) > 1, f"unobserved material/AO: {name}")
        reads[name] = {"charts": int(mask.sum()), "roughMedian": float(np.median(rough[mask])),
                       "metalMedian": float(np.median(metal[mask])), "aoRange": [int(ao[mask].min()), int(ao[mask].max())]}
    return reads


def main():
    # Reject a prohibited input before opening any atlas or mesh it points to.
    provenance = audit()
    manifest = json.loads((ASSETS / "pilot_manifest.json").read_text(encoding="utf8"))
    meshes, solid_results = {}, {}
    for name, entry in manifest["parts"].items():
        data = np.fromfile(ASSETS / entry["vertices"], dtype="<f4").reshape(-1, 14)
        indices = np.fromfile(ASSETS / entry["indices"], dtype="<u2" if entry["index_type"] == "uint16" else "<u4")
        require(len(data) == entry["vertex_count"] and len(indices) == 3*entry["triangle_count"], f"{name}: ABI count")
        require(np.isin(data[:, 9], [-1, 1]).all(), f"{name}: invalid tangent handedness")
        rect = entry.get("uv_atlas_rect")
        if rect:
            data[:, 10:12] = data[:, 10:12] * rect[:2] + rect[2:]
        meshes[name] = data[indices]
        solid_results[name] = geometry(name, meshes[name], entry["source_3d"])
    texture_names = ("albedo", "normal", "roughness", "metallic", "ao", "emissive")
    textures = {name: np.asarray(Image.open(ASSETS / manifest["textures"][name]["file"])) for name in texture_names}
    alternate = manifest["seed_variants"]["textures"]["roughness"]["file"]
    ranges = run_limits(meshes, textures, manifest, np.asarray(Image.open(ASSETS/alternate)))
    legacy = {name: data for name, data in meshes.items() if name.startswith(("a_", "b_", "c_"))}
    charts = atlas_charts(legacy, textures)
    material_results = pbr(charts)
    samples = texture_detail(legacy, textures)
    detail = test_detail(samples)
    prescriptions = material_prescription(meshes, textures, manifest)
    variants = variation_texels(manifest, textures)
    rays = ray_coverage(manifest["bake"]["stats"])
    stage2 = stage2_materials(meshes, textures, manifest)
    stage2_rays = ray_coverage(manifest["bake"]["stage2_stats"])
    regression = legacy_assets(manifest, textures)
    flat = meshes["a_core"].copy()
    flat[:, 2] = np.where(flat[:, 2] > np.median(flat[:, 2]), .09, 0)
    # Keep the claimed authoring metadata valid so the independent geometry veto must fire.
    thin = rejected(lambda: geometry("extruded-image", flat, manifest["parts"]["a_core"]["source_3d"]), "thin/two-plane")
    image_source = rejected(lambda: geometry("image-source", meshes["a_core"],
        {"method": "image_extrusion", "source_images": [DENIED[0]+"/"+DENIED[1]+".png"], "generator": "extrude"}), "not from a 3-D source")
    beauty = np.asarray(Image.fromarray(textures["albedo"]).convert("L"))
    fake = atlas_charts(legacy, {**textures, "normal": np.repeat(beauty[:, :, None], 3, axis=2)})
    false_normal = rejected(lambda: pbr(fake), "grayscale/invalid tangent normals")
    normal, rough, metal, ao, emission, zones = charts
    false_rm = rejected(lambda: pbr((normal, np.full_like(rough, 128), np.full_like(metal, 50), ao, emission, zones)),
                        "uniform or unseparated roughness/metallic")
    flat_charts = tuple(np.repeat(channel[:, :1], channel.shape[1], axis=1) for channel in samples[:3])
    false_texel = rejected(lambda: test_detail((*flat_charts, samples[3])), "flat UV triangles")
    print(json.dumps({"geometry": solid_results, "materials": material_results, "materialPrescription": prescriptions,
                      "rangeAudit":ranges, "sourceAudit":provenance,
                      "texelVariation": detail, "seedVariants": variants, "rays": rays,
                      "stage2": stage2, "stage2Rays": stage2_rays, "regression": regression, "craft35": craft_assets(manifest),
                      "negatives": {"extrusion": thin, "imageProvenance": image_source,
                                    "beautyAsNormal": false_normal, "uniformRM": false_rm, "flatUVChart": false_texel}},
                     ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except ValueError as error:
        sys.exit(str(error))
