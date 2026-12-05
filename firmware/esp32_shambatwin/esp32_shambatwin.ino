#include <WebSocketsClient.h>
#include <WiFi.h>

// Fill these in for the Wi-Fi hotspot shared with the development laptop.
const char *WIFI_SSID = "SHAMBA";
const char *WIFI_PASSWORD = "SHAMBA";

// Use the laptop's private/LAN IPv4 address, not localhost or 0.0.0.0.
const char *BRIDGE_HOST = "192.168.1.10";
const uint16_t BRIDGE_PORT = 8080;
const char *BRIDGE_PATH = "/";

constexpr uint8_t PUMP_LED_PIN = 2;  // DOIT ESP32 DEVKIT V1 onboard LED
constexpr uint8_t TOUCH_T0_GPIO = 4;
constexpr uint8_t TOUCH_T3_GPIO = 15;
constexpr uint8_t TOUCH_T4_GPIO = 13;
constexpr uint16_t TOUCH_THRESHOLD = 30;  // Tune for your board/wire/environment
constexpr uint16_t TOUCH_RELEASE_THRESHOLD = 38;
constexpr uint32_t TOUCH_DEBOUNCE_MS = 350;
constexpr uint32_t TOUCH_POLL_MS = 50;

WebSocketsClient webSocket;
uint32_t lastTouchPoll = 0;
uint32_t lastTouchEvent[3] = {0, 0, 0};
bool touchLatched[3] = {false, false, false};

uint16_t readTouchPin(uint8_t index) {
  switch (index) {
    case 0: return touchRead(TOUCH_T0_GPIO);  // T0
    case 1: return touchRead(TOUCH_T3_GPIO);  // T3
    default: return touchRead(TOUCH_T4_GPIO); // T4
  }
}

const char *pinName(uint8_t index) {
  switch (index) {
    case 0: return "T0";
    case 1: return "T3";
    default: return "T4";
  }
}

void sendTouchEvent(uint8_t index) {
  if (webSocket.isConnected()) {
    char payload[64];
    const int length = snprintf(payload, sizeof(payload),
                                "{\"type\":\"TOUCH_EVENT\",\"pin\":\"%s\"}",
                                pinName(index));
    if (length > 0 && static_cast<size_t>(length) < sizeof(payload)) {
      webSocket.sendTXT(reinterpret_cast<uint8_t *>(payload), static_cast<size_t>(length));
    }
    Serial.printf("Sent %s touch event\n", pinName(index));
  } else {
    Serial.printf("Touch %s ignored: bridge is offline\n", pinName(index));
  }
}

void onWebSocketEvent(WStype_t type, uint8_t *payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      Serial.println("Connected to ShambaTwin WebSocket bridge");
      break;
    case WStype_DISCONNECTED:
      Serial.println("Disconnected from bridge; pump LED set safe/off");
      digitalWrite(PUMP_LED_PIN, LOW);
      break;
    case WStype_TEXT: {
      // The app sends compact JSON with these exact field names. Check the
      // message type before honoring pumpLed so unrelated frames are ignored.
      String message;
      message.reserve(length + 1);
      for (size_t i = 0; i < length; i++) message += static_cast<char>(payload[i]);
      if (message.indexOf("\"type\":\"VALVE_STATE\"") >= 0) {
        const bool pumpActive = message.indexOf("\"pumpLed\":true") >= 0;
        digitalWrite(PUMP_LED_PIN, pumpActive ? HIGH : LOW);
        Serial.printf("Pump indicator: %s\n", pumpActive ? "ON" : "OFF");
      }
      break;
    }
    default:
      break;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PUMP_LED_PIN, OUTPUT);
  digitalWrite(PUMP_LED_PIN, LOW);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("Connecting to Wi-Fi hotspot %s", WIFI_SSID);
  while (WiFi.status() != WL_CONNECTED) {
    delay(300);
    Serial.print('.');
  }
  Serial.printf("\nWi-Fi connected; ESP32 IP: %s\n", WiFi.localIP().toString().c_str());

  webSocket.begin(BRIDGE_HOST, BRIDGE_PORT, BRIDGE_PATH);
  webSocket.onEvent(onWebSocketEvent);
  webSocket.setReconnectInterval(3000);
}

void loop() {
  webSocket.loop();
  const uint32_t now = millis();
  if (now - lastTouchPoll < TOUCH_POLL_MS) return;
  lastTouchPoll = now;

  for (uint8_t index = 0; index < 3; index++) {
    const uint16_t reading = readTouchPin(index);
    if (touchLatched[index]) {
      if (reading >= TOUCH_RELEASE_THRESHOLD) touchLatched[index] = false;
      continue;
    }

    if (reading < TOUCH_THRESHOLD && now - lastTouchEvent[index] >= TOUCH_DEBOUNCE_MS) {
      touchLatched[index] = true;
      lastTouchEvent[index] = now;
      Serial.printf("Touch %s reading: %u\n", pinName(index), reading);
      sendTouchEvent(index);
    }
  }
}
