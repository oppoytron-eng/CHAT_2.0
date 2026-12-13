const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { startTcpServer } = require('./transport/tcpServer');
const { startWsServer } = require('./transport/wsServer');

const IS_CLOUD = Boolean(process.env.RENDER || process.env.NODE_ENV === 'production');
const HOST = process.env.HOST || (IS_CLOUD ? '0.0.0.0' : '127.0.0.1');
const TCP_PORT = parseInt(process.env.TCP_PORT, 10) || (IS_CLOUD ? 3000 : (parseInt(process.env.PORT, 10) || 3000));
const WS_PORT = parseInt(process.env.WS_PORT, 10) || (IS_CLOUD ? (parseInt(process.env.PORT, 10) || 3001) : 3001);

startTcpServer(HOST, TCP_PORT);
startWsServer(HOST, WS_PORT);
