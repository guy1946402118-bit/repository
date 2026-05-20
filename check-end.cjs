const fs = require('fs');
const path = require('path');
const filePath = path.join(__dirname, 'src', 'pages', 'CmsPage.tsx');
const content = fs.readFileSync(filePath, 'utf8');
const match = content.match(/AnimatePresence/g);
console.log('AnimatePresence count:', match ? match.length : 0);