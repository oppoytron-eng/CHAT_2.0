const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { startTcpServer } = require('./transport/tcpServer');
const { startWsServer } = require('./transport/wsServer');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = parseInt(process.env.PORT, 10) || 3000;
const WS_PORT = parseInt(process.env.WS_PORT, 10) || 3001;

startTcpServer(HOST, PORT);
startWsServer(HOST, WS_PORT);
