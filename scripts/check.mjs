import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const files = [
    'pb_hooks/main.pb.js',
    'pb_hooks/pages/+middleware.js',
    'pb_public/sw.js',
    'pb_public/js/theme-init.js',
    'pb_public/js/layout-bootstrap.js',
];

const utilsDir = path.resolve(process.cwd(), 'pb_hooks/pages/utils');
for (const entry of fs.readdirSync(utilsDir)) {
    if (entry.endsWith('.js')) {
        files.push(path.join('pb_hooks/pages/utils', entry));
    }
}

for (const file of files) {
    execFileSync(process.execPath, ['-c', path.resolve(process.cwd(), file)], {
        stdio: 'inherit',
    });
}
