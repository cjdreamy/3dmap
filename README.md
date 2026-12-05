# ShambaTwin 3D 
—Precision Irrigation & Crop Planning Digital Twin



# Problem Solved:
-  Smallholder farmers waste water and lose yields to unpredictable dry spells because multi-zone soil sensors cost $15–$50 per node, while traditional timer irrigation ignores terrain slope and upcoming weather.

# How It Solves It:
-  Replaces expensive physical soil sensors with a 3D physics-based terrain & crop simulator driven by real local weather forecasts and Gemini AI, connected to our ESP32 acting as the physical irrigation valve controller.

so inshort :
 Cuts water usage and pumping costs without requiring farmers to buy sensor hardware.

live link :   https://shambatwin3d.onrender.com/






























<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/e604d25c-d635-41d2-bc3b-e5b4043f1e96

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies with npm (the committed package-lock.json is the source of truth):
   `npm ci`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Deploy on a Node.js host

Use the Node.js runtime, install dependencies from `package-lock.json`, run `npm run build` as the build command, and set the container/start command to `npm start`. Do not set the start command to `bun` or `node bun`. The app's production start script uses `tsx` (included in production dependencies) to run the TypeScript server on the host-provided `PORT`.

Only one dev-server instance should run at a time. If you run `npm run dev` again while ShambaTwin is already running, it will report the active instance instead of trying to bind its ports a second time. Stop the active instance with Ctrl+C in its original terminal before restarting.

## ESP32 Edge Node Setup

`npm run dev` starts both the ShambaTwin web app/API on port `3000` and a JSON WebSocket relay on port `8080`. The relay forwards frames between connected browser and ESP32 clients. The browser defaults to `ws://localhost:8080`; leave **Simulated Hardware Mode** on to demo without a board, or open the ESP32 drawer and choose **Live WebSocket** to connect.

### Flash the DOIT ESP32 DEVKIT V1

1. Install Arduino IDE, the Espressif ESP32 board package, and **WebSockets by Markus Sattler** from Library Manager. JSON frames in the sketch use fixed-format strings and need no ArduinoJson library.
2. Open [firmware/esp32_shambatwin/esp32_shambatwin.ino](firmware/esp32_shambatwin/esp32_shambatwin.ino). Set `WIFI_SSID` and `WIFI_PASSWORD` to the same private Wi-Fi/hotspot used by the laptop.
3. Find the laptop's Wi-Fi IPv4 address (on Linux, `hostname -I`) and set it as `BRIDGE_HOST`. Do not use `localhost` or `0.0.0.0` in the firmware; those are not the laptop's reachable LAN address from the ESP32.
4. Select **DOIT ESP32 DEVKIT V1**, choose the board's serial port, upload, then open Serial Monitor at `115200` baud.
5. Start `npm run dev` on the laptop, allow inbound TCP port `8080` on the private network if prompted, and set the app's Live WebSocket URL to `ws://localhost:8080` when the browser is on that same laptop. The ESP32 connects to `ws://<laptop-LAN-IP>:8080/`.
6. Confirm the drawer says **Connected**, then try its T0/T3/T4 test buttons. Physical touch inputs toggle Zone A (T0/GPIO 4), toggle Zone B (T3/GPIO 15), and activate Heatwave (T4/GPIO 13). The onboard LED (GPIO 2) follows the `pumpLed` field in valve-state messages.

The firmware uses `touchRead()` threshold `30` with a release threshold of `38` and edge-triggering. Touch readings vary by board, wiring, humidity, and power supply; inspect the printed readings and tune both constants if necessary. Attach a short insulated jumper wire to the touch GPIO and touch only its free end. Keep the ESP32 and all prototype wiring low-voltage. GPIO 2 is only an indicator output in this sketch: **never connect a pump, solenoid, mains voltage, or other load directly to an ESP32 pin**. Real pumps/valves need a correctly rated isolated driver/relay, protection, power supply, and appropriate electrical review; this example does not implement those outputs.

The relay is intended for a trusted private LAN/hotspot and does not provide authentication or encryption. Do not expose port `8080` to the public internet. If another process already uses that port, set `ESP32_WS_PORT` in the environment and use the matching port in both the app drawer and firmware.
