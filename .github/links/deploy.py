"""Fetch only the fixed register and compare the published index without credentials."""
from pathlib import Path
import os
import subprocess
import sys
import time
from inventory import SOURCE, ROOT

SITE = 'https://dse-alumni-project.github.io/source-archives.json'


def download(url, limit):
    # No redirects, authentication, downloaded scripts or browser session.
    return subprocess.check_output(['curl', '-q', '-fsS', '--max-time', '18',
                                    '--proto', '=https', '--max-filesize', str(limit), url])


def matches():
    try:
        actual = download(SITE + '?revision=' + os.environ['GITHUB_RUN_ID'], 2 * 1024 * 1024)
        return actual == (ROOT / 'source-archives.json').read_bytes()
    except subprocess.CalledProcessError:
        return False


if __name__ == '__main__':
    if sys.argv[1:] == ['register']:
        path = ROOT / 'out/register.html'
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(download(SOURCE, 6 * 1024 * 1024))
    elif sys.argv[1:] == ['pending']:
        if not matches():
            time.sleep(10)
            if not matches():
                with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
                    print('repair=true', file=out)
    elif sys.argv[1:] == ['verify']:
        for _ in range(15):
            if matches():
                print('The deployed source archive matches the GitHub commit.')
                break
            time.sleep(10)
        else:
            raise SystemExit('The Pages build could not be verified.')
    else:
        raise SystemExit('Unexpected deployment operation')
