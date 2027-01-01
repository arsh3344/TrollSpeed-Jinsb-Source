TrollSpeed for Jinsb — ready-to-host source bundle

This is NOT an IPA. Host this folder on a static HTTPS website, such as GitHub Pages.
Keep repo.json at the site root and keep the packages/ folder beside it.

GitHub Pages quick steps:
1. Create a new public GitHub repository.
2. Upload repo.json and the packages/ folder from this archive to the repository root.
3. Repository Settings -> Pages -> Deploy from a branch -> main -> /(root) -> Save.
4. Wait until GitHub Pages publishes the site.
5. In Jinsb, open Sources, add the site root URL (for example https://YOUR-USERNAME.github.io/YOUR-REPO/), then refresh.
6. Enable TrollSpeed, then use Inject. Turn off Jinsb's built-in NetHUD while testing.

Compatibility note: actual SpringBoard UI host lookup must be tested on the target iOS build.
