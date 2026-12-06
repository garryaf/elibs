# eLIS Analyzer Bridge Agent

Service lokal ringan (Node.js >= 18) untuk menghubungkan mesin lab fisik (**Sysmex**, **Mindray**, **Cobas**, dll.) ke endpoint `POST /api/v1/analyzer/ingest`.

## Mode yang Didukung
1. **TCP / HL7 MLLP** (`BRIDGE_TCP_PORT=2575`) — menerima frame `\x0b...\x1c\r`, meneruskan ke eLIS, lalu mengirim `HL7 ACK` balik ke alat.
2. **ASTM E1394 over TCP** — merespons `ENQ`/`EOT` dengan `ACK` dan meneruskan record `H/P/O/R/L`.
3. **Watch Folder** (`BRIDGE_WATCH_DIR`) — otomatis membaca file `.hl7`/`.astm`/`.txt` yang di-drop middleware alat dan memindahkannya ke subfolder `processed/`.
4. **Serial RS-232** (`BRIDGE_SERIAL_PORT`) — opsional, cukup `npm install serialport` lalu set `BRIDGE_SERIAL_PORT=COM3` atau `/dev/ttyUSB0`.

## Menjalankan
```bash
ELIS_API_URL="https://elab.siikasep.web.id" \
ELIS_EMAIL="analis@klinik.id" \
ELIS_PASSWORD="password" \
ANALYZER_CODE="SYSMEX_XN" \
BRIDGE_TCP_PORT=2575 \
node index.js
```
