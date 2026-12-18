# Glucose for BUSY Bar

Shows your FreeStyle Libre glucose on a BUSY Bar, using LibreLinkUp. Runs on the bar itself over Wi-Fi.
[Instrucciones en español](README.es.md)

![Front screen, demo data](screenshots/front-1.png)

> **Not a medical device.** For information only. It has no alarms, and readings can be late, missing or wrong.
> Don't use it for treatment or dosing decisions, and keep the alarms of your Libre app on.
>
> **Unofficial.** Not made, endorsed or supported by Abbott. FreeStyle Libre and LibreLinkUp are Abbott trademarks.
> LibreLinkUp has no public API, so the app can stop working at any time, and Abbott's terms may not allow this kind of access.

## Features

- Current value, trend arrow and graph of the last 1, 3, 6 or 12 hours
- Green in range, red low, amber high, plus an OK / LOW / HIGH label
- Your limits marked on the graph, and the days left on your sensor
- Old readings never look current: grey after 7 minutes, `---` after 15
- mg/dL or mmol/L, English or Spanish

## Install

You need a BUSY Bar with firmware 1.6.2 or later, connected to Wi-Fi.

1. In the Libre app, share your data with a LibreLinkUp account. In LibreLinkUp, accept the invitation and check you see the readings.
2. Get the `.tgz` file from the [Apps Catalog](https://apps.busy.app), or build it yourself (see Development).
3. Connect the bar over USB, open http://10.0.4.20, go to **Apps > Add app** and upload the file.
4. Open **Glucose** there, type your LibreLinkUp email and password, and press **Start**.

The password is stored unencrypted on the bar: use one you don't use anywhere else. See [PRIVACY.md](PRIVACY.md).

## Controls

Wheel: graph hours. OK: refresh now. Back: quit.

## Settings

- **Person to show:** if your account follows several people, 1 is the first. Check the name on the back screen.
- **Sensor length:** 14 days for Libre 2 and 3, 15 for the Plus sensors. Libre doesn't say which one you have.
- **Language, units, low and high limits, refresh interval**
- **Demo mode:** fake data, marked DEMO on both screens

## Development

`npm install`, `npm run build`, `npm test`. With the bar on USB: `npm run app:install && npm run app:run`.

## License

MIT
