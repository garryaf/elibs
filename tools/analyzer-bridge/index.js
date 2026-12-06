#!/usr/bin/env node
/**
 * eLIS Analyzer Bridge Agent (TCP/MLLP, ASTM/HL7, Watch-Folder, Optional Serial)
 *
 * Bridges physical lab analyzers (Sysmex, Mindray, Cobas, etc.) to:
 *   POST ${ELIS_API_URL}/api/v1/analyzer/ingest
 */

const net = require('net');
const fs = require('fs');
const path = require('path');

const ELIS_API_URL = (process.env.ELIS_API_URL || 'http://localhost:3001').replace(/\/$/, '');
const ELIS_EMAIL = process.env.ELIS_EMAIL || '';
const ELIS_PASSWORD = process.env.ELIS_PASSWORD || '';
let cachedToken = process.env.ELIS_API_TOKEN || '';

const TCP_PORT = Number(process.env.BRIDGE_TCP_PORT || 2575);
const TCP_HOST = process.env.BRIDGE_TCP_HOST || '0.0.0.0';
const ANALYZER_CODE = process.env.ANALYZER_CODE || 'ANALYZER_BRIDGE';
const WATCH_DIR = process.env.BRIDGE_WATCH_DIR || '';
const SERIAL_PORT_PATH = process.env.BRIDGE_SERIAL_PORT || '';
const SERIAL_BAUD = Number(process.env.BRIDGE_SERIAL_BAUD || 9600);

const MLLP_START = '\x0b';
const MLLP_END = '\x1c\r';
const ASTM_ENQ = '\x05';
const ASTM_ACK = '\x06';
const ASTM_EOT = '\x04';

async function getAuthToken(forceRefresh = false) {
  if (cachedToken && !forceRefresh) return cachedToken;
  if (!ELIS_EMAIL || !ELIS_PASSWORD) {
    throw new Error('Set ELIS_API_TOKEN or ELIS_EMAIL + ELIS_PASSWORD');
  }

  const res = await fetch(`${ELIS_API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ELIS_EMAIL, password: ELIS_PASSWORD }),
  });

  if (!res.ok) {
    throw new Error(`Login gagal (${res.status}): ${await res.text()}`);
  }

  const data = await res.json();
  const token = data?.accessToken || data?.data?.accessToken;
  if (!token) throw new Error('Token tidak ditemukan di response login');
  cachedToken = token;
  return token;
}

async function forwardToElis(rawMessage) {
  let token = await getAuthToken(false);
  let res = await fetch(`${ELIS_API_URL}/api/v1/analyzer/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      rawMessage,
      analyzerCode: ANALYZER_CODE,
    }),
  });

  if (res.status === 401 && ELIS_EMAIL && ELIS_PASSWORD) {
    token = await getAuthToken(true);
    res = await fetch(`${ELIS_API_URL}/api/v1/analyzer/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        rawMessage,
        analyzerCode: ANALYZER_CODE,
      }),
    });
  }

  const json = await res.json();
  if (!res.ok) {
    throw new Error(`Ingest gagal (${res.status}): ${JSON.stringify(json)}`);
  }
  return json?.data ?? json;
}

function startTcpServer() {
  const server = net.createServer((socket) => {
    const remote = `${socket.remoteAddress}:${socket.remotePort}`;
    console.log(`[TCP] Analyzer terhubung: ${remote}`);
    let buffer = '';

    socket.on('data', async (chunk) => {
      const text = chunk.toString('utf-8');

      // Respond ENQ immediately for ASTM handshake
      if (text.includes(ASTM_ENQ)) {
        socket.write(ASTM_ACK);
      }

      buffer += text;

      // 1. Check HL7 MLLP complete frame (\x0b ... \x1c\r)
      while (buffer.includes(MLLP_START) && buffer.includes('\x1c')) {
        const startIdx = buffer.indexOf(MLLP_START);
        const endIdx = buffer.indexOf('\x1c', startIdx);
        const payload = buffer.slice(startIdx + 1, endIdx).trim();
        buffer = buffer.slice(endIdx + 2);

        if (payload) {
          try {
            const result = await forwardToElis(payload);
            console.log(
              `[HL7] ${result.matchedCount}/${result.totalObservations} hasil tersimpan`,
            );
            if (result.ackMessage) {
              socket.write(`${MLLP_START}${result.ackMessage}${MLLP_END}`);
            }
          } catch (err) {
            console.error(`[HL7 ERROR] ${err.message}`);
          }
        }
      }

      // 2. Check ASTM EOT (\x04) or Terminator record (L|1|N)
      if (buffer.includes(ASTM_EOT) || /L\|\d+\|[A-Z]?\r?\n?$/.test(buffer)) {
        const payload = buffer.trim();
        buffer = '';
        if (payload && !payload.startsWith(MLLP_START)) {
          socket.write(ASTM_ACK);
          try {
            const result = await forwardToElis(payload);
            console.log(
              `[ASTM] ${result.matchedCount}/${result.totalObservations} hasil tersimpan`,
            );
          } catch (err) {
            console.error(`[ASTM ERROR] ${err.message}`);
          }
        }
      }
    });

    socket.on('error', (err) => {
      console.error(`[TCP ERROR ${remote}] ${err.message}`);
    });
  });

  server.listen(TCP_PORT, TCP_HOST, () => {
    console.log(
      `[eLIS Bridge] Listening TCP/MLLP di ${TCP_HOST}:${TCP_PORT} -> ${ELIS_API_URL}`,
    );
  });
}

function startWatchFolder() {
  if (!WATCH_DIR) return;
  const doneDir = path.join(WATCH_DIR, 'processed');
  fs.mkdirSync(doneDir, { recursive: true });
  console.log(`[eLIS Bridge] Watching folder: ${WATCH_DIR}`);

  fs.watch(WATCH_DIR, async (_event, filename) => {
    if (!filename || filename === 'processed') return;
    const fullPath = path.join(WATCH_DIR, filename);
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) return;

    try {
      const content = fs.readFileSync(fullPath, 'utf-8');
      if (content.trim()) {
        const result = await forwardToElis(content);
        console.log(
          `[FILE ${filename}] ${result.matchedCount}/${result.totalObservations} tersimpan`,
        );
        fs.renameSync(fullPath, path.join(doneDir, `${Date.now()}-${filename}`));
      }
    } catch (err) {
      console.error(`[FILE ERROR ${filename}] ${err.message}`);
    }
  });
}

async function startSerialIfConfigured() {
  if (!SERIAL_PORT_PATH) return;
  try {
    const { SerialPort } = require('serialport');
    const port = new SerialPort({ path: SERIAL_PORT_PATH, baudRate: SERIAL_BAUD });
    let buffer = '';
    console.log(
      `[eLIS Bridge] Serial connected: ${SERIAL_PORT_PATH} (${SERIAL_BAUD} baud)`,
    );

    port.on('data', async (chunk) => {
      const text = chunk.toString('utf-8');
      if (text.includes(ASTM_ENQ)) port.write(ASTM_ACK);
      buffer += text;
      if (buffer.includes(ASTM_EOT) || text.includes('\x1c')) {
        const payload = buffer.replace(/[\x0b\x1c]/g, '').trim();
        buffer = '';
        port.write(ASTM_ACK);
        if (payload) {
          try {
            const result = await forwardToElis(payload);
            console.log(
              `[SERIAL] ${result.matchedCount}/${result.totalObservations} tersimpan`,
            );
          } catch (err) {
            console.error(`[SERIAL ERROR] ${err.message}`);
          }
        }
      }
    });
  } catch (err) {
    console.error(
      `[SERIAL] Gagal membuka ${SERIAL_PORT_PATH}. Jalankan 'npm install serialport' jika butuh RS-232: ${err.message}`,
    );
  }
}

startTcpServer();
startWatchFolder();
startSerialIfConfigured();
