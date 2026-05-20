const { spawn } = require('child_process');
const path = require('path');
const server = spawn('node', ['server/dist/index.js'], {
  cwd: path.dirname(__dirname),
  stdio: 'inherit',
  shell: true,
  detached: true
});
server.unref();
console.log('Backend started');