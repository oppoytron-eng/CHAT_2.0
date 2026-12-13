const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const fs = require('fs');
const readline = require('readline');
const chalk = require('chalk');
const { io } = require('socket.io-client');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const { MSG_TYPES } = require('../shared/constants');
const { parseCommand } = require('../shared/commandParser');

const argv = yargs(hideBin(process.argv))
  .option('name', { alias: 'n', type: 'string', default: 'invite' })
  .option('host', { type: 'string', default: process.env.HOST || '127.0.0.1' })
  .option('port', { type: 'number', default: parseInt(process.env.WS_PORT, 10) || 3001 })
  .argv;

let currentUser = argv.name;
const socket = io(`http://${argv.host}:${argv.port}`);

socket.on('connect', () => {
  console.log(chalk.cyan(`[WS] Connecté à http://${argv.host}:${argv.port}`));
});

socket.on('chat-event', (msg) => {
  switch (msg.type) {
    case MSG_TYPES.SERVER_HELLO:
      console.log(chalk.green(`[SERVEUR] ${msg.message}`));
      break;
    case MSG_TYPES.AUTH_OK:
      if (msg.username) currentUser = msg.username;
      console.log(chalk.green.bold(`[AUTH] ${msg.message}`));
      console.log(chalk.gray('Cmds: s; | history; | b; | ls; | q; | cg;grp[;private] | j; | groups; | members; | bg; | messages; | leave; | invite; | invitations; | accept; | decline; | kick; | ban; | unban; | states; | session-save; | session-delete; | session-download;'));
      break;
    case MSG_TYPES.SEND: console.log(chalk.magenta(`[Privé de ${msg.sender}] ${msg.message}`)); break;
    case MSG_TYPES.HISTORY_RES:
      console.log(chalk.magenta(`--- Historique MP avec ${msg.withUser} ---`));
      msg.messages.forEach(m => console.log(`  [${m.time}] ${m.sender}: ${m.message}`));
      break;
    case MSG_TYPES.BROADCAST: console.log(chalk.cyan(`[Global - ${msg.sender}] ${msg.message}`)); break;
    case MSG_TYPES.LIST_RESPONSE: console.log(chalk.blue(`[Connectés] ${msg.users.join(', ')}`)); break;
    case MSG_TYPES.NOTIFY_JOIN:
    case MSG_TYPES.NOTIFY_LEAVE: console.log(chalk.yellow(`[INFO] ${msg.message}`)); break;
    case MSG_TYPES.GROUP_NOTIFY: console.log(chalk.yellow(`[${msg.group}] ${msg.message}`)); break;
    case MSG_TYPES.GROUP_BROADCAST: console.log(chalk.greenBright(`[${msg.group} - ${msg.sender}] ${msg.message}`)); break;
    case MSG_TYPES.GROUP_LIST_RES: console.log(chalk.blue(`[Groupes] ${msg.groups.join(', ') || 'Aucun'}`)); break;
    case MSG_TYPES.GROUP_MEMBERS_RES: console.log(chalk.blue(`[Membres ${msg.group}] ${msg.members.join(', ')}`)); break;
    case MSG_TYPES.GROUP_MESSAGES_RES:
      console.log(chalk.blue(`--- Historique ${msg.group} ---`));
      msg.messages.forEach(m => console.log(`  [${m.time}] ${m.sender}: ${m.message}`));
      break;
    case MSG_TYPES.INVITATIONS_RES:
      console.log(chalk.blue(`--- Invitations en attente (${msg.invitations.length}) ---`));
      msg.invitations.forEach(i => console.log(`  Groupe: ${i.group_name} (par ${i.inviter} le ${i.created_at})`));
      break;
    case MSG_TYPES.GROUP_STATES_RES:
      console.log(chalk.blue(`--- Événements ${msg.group} ---`));
      msg.states.forEach(s => console.log(`  [${s.time}] ${s.event}`));
      break;
    case MSG_TYPES.SESSION_DATA: {
      const fileName = `session-${msg.sessionName}.json`;
      fs.writeFileSync(fileName, JSON.stringify(msg.snapshot, null, 2));
      console.log(chalk.green(`[SESSION] Exportée localement dans ${fileName}`));
      break;
    }
    case MSG_TYPES.ERROR: console.log(chalk.red(`[ERREUR] ${msg.message}`)); break;
  }
});

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.on('line', (line) => {
  if (!line.trim()) return;
  const parsed = parseCommand(line, currentUser);
  if (parsed.error) return console.log(chalk.red(`[SYNTAXE] ${parsed.error}`));
  socket.emit('chat-command', parsed);
  if (parsed.type === MSG_TYPES.QUIT) process.exit(0);
});

socket.on('disconnect', () => {
  console.log(chalk.yellow('Déconnecté du serveur WebSocket.'));
  process.exit(0);
});
