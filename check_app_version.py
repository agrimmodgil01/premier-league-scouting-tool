"""Fail when the Android app has changed since its version was released. Every app change needs a new version."""
import re
import subprocess

GRADLE = "android/app/build.gradle"
# The app bundles dist/ and static/. Scheduled jobs regenerate these data files, and installed apps download them.
DATA = {"dist/season-v1.json", "dist/clubs-v1.json", "dist/players.js", "dist/h2h.js"}
LEAGUE_DATA = re.compile(r"static/leagues/([^/]+/(season-v1|clubs-v1|h2h)|similarity-v1|schedule-v1)\.json")


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout


def version(text):
    return (int(re.search(r"versionCode (\d+)", text)[1]), re.search(r"versionName '([\d.]+)'", text)[1])


def problem(current, released, changed):
    """Explain what is wrong with the app version, or return None."""
    files = [f for f in changed if f not in DATA and not LEAGUE_DATA.fullmatch(f) and not f.startswith("android/app/src/test/")]
    if current[1] == released[1]:
        return f"The app changed since {released[1]}. Raise versionCode and versionName in {GRADLE}: " + ", ".join(files) \
            if files else None
    if current[0] <= released[0]:
        return f"versionCode must be higher than {released[0]}, or phones will refuse the update."
    return None


if __name__ == "__main__":
    tags = git("tag", "--list", "v*", "--sort=-v:refname").split()
    if not tags:
        print("Nothing released yet, or the tags are missing: git fetch --tags")
        raise SystemExit
    with open(GRADLE, encoding="utf-8") as source:
        now = version(source.read())
    error = problem(now, version(git("show", f"{tags[0]}:{GRADLE}")),
                    git("diff", "--name-only", tags[0], "--", "android", "dist", "static").split("\n")[:-1])
    if error:
        raise SystemExit(error)
    print(f"App version {now[1]} is fine. Latest release: {tags[0]}.")
