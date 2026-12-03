"""Package the committed, directly served game. Run from any directory with Python 3 and Git."""
import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
RUNTIME = ('index.html', 'sw.js', 'favicon.ico', 'src', 'assets')
GUIDE = """Echo Alchemist V2 / 回声炼金师
解压整个目录。打开终端，进入 index.html 所在目录并执行
python -m http.server 3002 --bind 127.0.0.1
用浏览器访问 http://127.0.0.1:3002/ 。按 Ctrl+C 可关闭。
默认使用像素画面。曾选位图模式的浏览器可在网址后加 ?art=pixel。
本版沿用原作网络依赖，首次启动请联网加载 Tailwind、PixiJS 及备用字体。
"""

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    output = parser.parse_args().output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as folder:
        temporary = Path(folder) / 'game.zip'
        subprocess.run(['git', 'archive', '--format=zip', '-o', str(temporary),
                        'HEAD', '--', *RUNTIME], cwd=ROOT, check=True)
        with ZipFile(temporary, 'a') as archive:
            archive.writestr('游玩说明.txt', GUIDE)
        temporary.replace(output)
    print(output)

if __name__ == '__main__':
    main()
