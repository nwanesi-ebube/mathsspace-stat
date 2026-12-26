// Copies the built web app into desktop/web and makes the icon from the SVG.
const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');

const desktop = path.join(__dirname, '..');
const dist = path.join(desktop, '..', 'dist');
const web = path.join(desktop, 'web');

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html is missing. Run "npm run build" in the project root first.');
  process.exit(1);
}
fs.rmSync(web, { recursive: true, force: true });
fs.cpSync(dist, web, { recursive: true });

const svg = fs.readFileSync(path.join(desktop, 'assets', 'icon.svg'), 'utf8');
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1024 } }).render().asPng();
fs.mkdirSync(path.join(desktop, 'build'), { recursive: true });
fs.writeFileSync(path.join(desktop, 'build', 'icon.png'), png);
console.log('Web app copied and icon created.');
