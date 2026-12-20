"""Thirty-two bars of skin, stick and brass. Each cell is one sixteenth."""
COMBAT = """
B..t..k.S.....r.  .k..R.....K..s..  K.....B...S..t.k  t...S..K....r...
B..k.S....k.R...  ..R..K..s..k..t.  K.t.k..S..b.R..s  B.....r...tsTm..
K..r..S..k..B...  .t..k..S..t.R..k  B...S.t..k.r..t.  ..K..R..s..k..S.
...K..S..B...r..  K......k..S..k.t  b..K..R.S..t..m.  B...s.....tstSTm
k..t.S..B...R...  ..R..b..K.t.S..k  B..k..S....K..s.  .t..S..k..R..B..
K..s..b.S..K..R.  t..K..R...s..k.t  B...S..m.K..R..t  K..S..t..m..TStm
B.....r.....k...  ...K..S...b...s.  k.R...B..S..t..k  t..K..s...R...m.
K..k..R.S.....b.  ..t.S..b..K..s..  B..t..K..R..tTm.  K...S......tssT.
"""
RAGE = """
B..M..k..B.S..m.  ...K.S..m..B..T.  k.M..B..S..k.sTm  B....t.SM..K....
..M..K...B..s.T.  K..s..M..k..B..m  .B..M..T..K.S..k  K..M...s..m.TStm
...B..M.k..S..B.  k.M..m..B.S..k.t  B..K.S..M...k..T  ..T..b..S..B..m.
K..M...k.B..M..t  m..k.SM..K.s..B.  .B..K..M..s.TStm  B..M............
b...............  ................  ............t...  ..........ttssTm
B..S..M...K..m.S  K....M..B..T.S.k  m..B..K.S..M...T  B..M..t..S......
K..B..S..m.M..k.  ..M..k.B..T..S..  B.M..k..S..b..Tm  k..s..B...M..K..
.B..S..K..m.M..t  K..m..S.B..k.sTm  B..K..M..t.SM..k  M..B..K.S.......
"""
PARTS = {"combat": COMBAT.split(), "boss_rage": RAGE.split()}
for part in PARTS.values():
    assert len(part) == 32 and all(len(row) == 16 for row in part)

STICKS = {
    "R": ("rim", .69, .56), "r": ("rim", .39, .55), "S": ("snare", .91, .32),
    "s": ("snare", .49, .32), "t": ("tap", .35, -.4), "T": ("tom", .84, -.49),
    "m": ("tom", .63, .52), "M": ("march", 1, -.43),
}
PROCESSION = [
    (0, 6, 12), (8,), (0, 10), (3, 12), (0, 7), (0, 6, 10), (4, 9), (0,),
    (0, 10), (3, 8), (0, 6, 12), (8,), (0, 4, 11), (6,), (0, 3, 9), (0,),
    (8,), (), (0, 10), (6,), (0, 6, 12), (0, 10), (4, 8), (0, 3),
    (0, 7), (10,), (0, 4, 12), (6, 10), (0, 9, 12), (3, 8), (0, 6), (0,),
]


def percussion(desk, scene, bar, dynamic, low):
    def hit(kit, step, strength, pan=0, shift=0, duration=None):
        desk.hit(kit, 16*bar+step, strength*dynamic, pan, shift, duration)

    # Timpani 3 speaks near C#3. Keep the pedal within a fourth.
    pedal = (low-49+6)%12-6
    if scene == "sanctuary":
        if bar not in (3, 9, 15, 23, 25, 31):
            hit("skin", (0, 8, 6, 10, 0, 3, 8, 4)[bar%8], .45, -.23, -3)
        if bar in (2, 6, 10, 13, 16, 19, 21, 28, 30):
            hit("shaker", 10, .11, .53, -4)
        if bar in (7, 15, 23):
            hit("splash", 12, .065, .62)
        return
    if scene == "boss_calm":
        for at in PROCESSION[bar]:
            hit("timp", at, .86 if not at else .68, .31, pedal)
            if not at:
                hit("big", at, .63)
            hit("march", at, .43, -.42)
        if bar in (0, 8, 14, 20, 24, 30):
            hit("splash", 0, .25, -.65)
        if bar in (3, 7, 11, 14, 19, 23, 27, 31):
            hit("roll", 8, .76, -.23, pedal, 8*desk.step)
        return

    rage = scene == "boss_rage"
    anchors = {0: 1.01, 8: .82} if rage else {0: .86, 8: .64}
    if bar in ((0, 8, 20, 24, 30) if rage else (0, 8, 16, 26)):
        hit("crash" if rage else "splash", 0, .24, -.66)
    for at, mark in enumerate(PARTS[scene][bar]):
        # The first and third beats carry the march. Use a single beater
        # even when the written accents fall on top of that pulse.
        if at in anchors or mark in "BbKk":
            amount = anchors.get(at, .76 if mark.isupper() else .54)
            hit("kick", at, amount*.72, 0, 2)
            if at in anchors or mark in "Bb":
                hit("big", at, amount*.71)
                hit("timp", at, amount*.75, -.39, pedal)
            if mark in "BbKk" and (rage or mark != "k" or at%2 == 0 or at == 15):
                hit("tap", at, amount*.39, .49)
        if mark in STICKS:
            kit, strength, pan = STICKS[mark]
            hit(kit, at, strength, pan)
        elif mark not in ".BbKk":
            raise ValueError(mark)
    if not rage and bar not in (7, 15, 23, 31):
        for at in ((2, 6, 10, 14) if bar%2 else (2, 5, 10)):
            hit("hat", at, .11 if at == 10 else .078, -.64)
    if rage and bar in (7, 14, 19, 23, 29, 31):
        hit("roll", 10, .65, .42, pedal, 6*desk.step)

