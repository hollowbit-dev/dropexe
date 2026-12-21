<p align="center">
  <a href="https://hollowbit.dev/dropexe/"><img src="assets/icon.png" width="96" height="96" alt="DropExe icon"></a>
</p>

<h1 align="center">DropExe</h1>

<p align="center"><b>Windows games on your Mac. Free.</b></p>
<p align="center">An easy way to play Windows games on your Apple Silicon Mac, built on Wine.</p>

<p align="center">
  <a href="https://github.com/hollowbit-dev/dropexe/releases/latest"><img src="https://img.shields.io/github/v/release/hollowbit-dev/dropexe?style=flat-square&label=release&color=7b8cff" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/price-free-22c55e?style=flat-square" alt="Free">
  <img src="https://img.shields.io/badge/platform-Apple_Silicon_Mac-555?style=flat-square" alt="Platform">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-a78bfa?style=flat-square" alt="MIT licence"></a>
</p>

<p align="center"><img src="screenshots/dropexe-library.png" width="880" alt="DropExe library with game covers on a shelf"></p>

## What it does

- **One shelf for every game.** *Find my games* pulls in your Steam library (with Steam's own art and logos), Windows games in your folders, and your Mac games.
- **Search and gallery view.** Type to find a game (⌘F), and switch between the shelf and a grid of every cover.
- **Drop an .exe.** Drag any Windows game, app or installer onto the window. DropExe runs installers, finds what they added, and names it with its real icon.
- **One-click stores.** Steam and Epic Games install with one button (Windows Steam games run: tested with Ultimate Custom Night). GOG Galaxy and Battle.net open their own installers.
- **Make it run.** If a game crashes or won't start, DropExe tries one fix at a time (Metal, Vulkan or classic graphics, Microsoft runtimes, Windows 7 mode, a window) and keeps the first that works.
- **Real Mac apps.** Add any game to Launchpad and Spotlight.
- **The rest:** Retina sharpness switch, controller check, play time, and Remove that can move a game's files to the Trash.

> Ubisoft Connect and the EA app don't work yet. Games with anti-cheat won't run. Windows-only Steam games need DropExe's own Steam (Stores tab).
>
> **DirectX 12:** on Apple silicon, turn on Apple's D3DMetal engine (••• menu, Graphics: Apple D3DMetal). DropExe downloads Apple's Game Porting Toolkit only after you accept Apple's licence (free, non-commercial use). "Make it run" tries it too once it's on. Not yet for games inside DropExe's Steam.

## Install

Download the .dmg from the [latest release](https://github.com/hollowbit-dev/dropexe/releases/latest) and drag DropExe to Applications. The first time, right-click it and choose **Open**, because the app isn't signed yet. On first launch DropExe downloads its Windows engine (about 240 MB, plus about 240 MB more if you add Steam).

## How it works

DropExe is a launcher built on free, open-source work:

- [Wine](https://www.winehq.org/) (LGPL), using [Gcenx's macOS builds](https://github.com/Gcenx/macOS_Wine_builds) for games and apps
- [Sikarugir](https://github.com/Sikarugir-App)'s Wine 10 engine for Steam, whose window stays black on Wine 11
- [DXMT](https://github.com/3Shain/dxmt) (DirectX 11 to Metal) and [DXVK-macOS](https://github.com/Gcenx/DXVK-macOS) (DirectX to Vulkan)
- [Mona Sans](https://github.com/github/mona-sans) (OFL) for the interface

Thanks to [Highball](https://github.com/gauthierpiarrette/highball), whose open notes helped pin down the Steam window problem. None of these engines are bundled in this repo: DropExe downloads them from their own releases on first use.

## Support Wine

DropExe wouldn't exist without Wine. It's free, but making Wine isn't. [CodeWeavers](https://www.codeweavers.com/crossover), who make CrossOver, say their developers make about two thirds of Wine's code changes. If DropExe is useful to you, please consider:

- [Buying CrossOver](https://www.codeweavers.com/crossover), which helps fund that work
- [Donating to Wine](https://www.winehq.org/donate)

DropExe isn't affiliated with CodeWeavers or the Wine project, and earns nothing from these links.

## Develop

```sh
npm install
npm start
node test/shots.mjs /tmp/shot   # demo screenshots
```

## Support Hollowbit

DropExe is free and always will be. If it saved you some time, you can leave a tip on [Ko-fi](https://ko-fi.com/hollowbit). It helps me keep making free apps.

## More free apps from Hollowbit

- **[Melodyshaper](https://hollowbit.dev/melodyshaper/)**: hum a tune into a song
- **[Clipshaper](https://hollowbit.dev/clipshaper/)**: long videos to short clips
- **[Diskshaper](https://hollowbit.dev/diskshaper/)**: free up disk space safely
- **[Fileshaper](https://hollowbit.dev/fileshaper/)**: compress, convert, sign PDFs

Also from the maker: [Mendrail](https://mendrail.com/check), a free break test for apps built with AI tools.
