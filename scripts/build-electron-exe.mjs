import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const root = fs.realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));
process.chdir(root);

const stageDir = path.join(root, 'electron-stage');
const appStageDir = path.join(stageDir, 'app');

/** Wraps a 256x256 PNG buffer into a valid single-image Windows .ico container. */
function pngToIco(pngBuffer) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(1, 4); // count = 1

  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0); // width 0 => 256
  entry.writeUInt8(0, 1); // height 0 => 256
  entry.writeUInt8(0, 2); // color palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(pngBuffer.length, 8); // image size
  entry.writeUInt32LE(22, 12); // offset (6 + 16)

  return Buffer.concat([header, entry, pngBuffer]);
}

function runCmd(cmd, args, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {...process.env, ...extraEnv},
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

async function main() {
  const skipNext = process.argv.includes('--skip-next');
  console.log('=== [1/4] Generating Windows app icon (.png + .ico) ===');
  fs.mkdirSync(stageDir, {recursive: true});
  const srcLogo = path.join(root, 'public', 'icons', 'work-inventory-logo.jpg');
  const fallbackLogo = path.join(root, 'public', 'chalong-logo.jpg');
  const iconSource = fs.existsSync(srcLogo) ? srcLogo : fallbackLogo;

  const png256 = await sharp(iconSource)
    .resize(256, 256, {fit: 'cover'})
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(stageDir, 'app-icon.png'), png256);
  fs.writeFileSync(path.join(stageDir, 'app-icon.ico'), pngToIco(png256));

  if (!skipNext) {
    console.log('=== [2/4] Building Next.js Standalone Desktop Bundle ===');
    runCmd('npm.cmd', ['run', 'build'], {
      SARABUN_BUILD: 'desktop',
      NEXT_PUBLIC_APP_MODE: 'FULL',
    });
  } else {
    console.log('=== [2/4] Skipping Next.js build (--skip-next) ===');
  }

  console.log('=== [3/4] Staging Standalone Runtime (Zero .env secrets) ===');
  fs.rmSync(appStageDir, {recursive: true, force: true});
  fs.mkdirSync(appStageDir, {recursive: true});

  const standaloneSrc = path.join(root, '.next-desktop', 'standalone');
  const depsStageDir = path.join(stageDir, 'standalone-deps');
  fs.rmSync(depsStageDir, {recursive: true, force: true});

  for (const name of ['.next-desktop', 'server.js', 'package.json']) {
    const from = path.join(standaloneSrc, name);
    if (!fs.existsSync(from)) {
      throw new Error(`Missing standalone artifact: ${from}`);
    }
    fs.cpSync(from, path.join(appStageDir, name), {
      recursive: true,
      dereference: true,
      filter: file => !path.basename(file).startsWith('.env'),
    });
  }
  const standaloneNodeModules = path.join(standaloneSrc, 'node_modules');
  if (!fs.existsSync(standaloneNodeModules)) {
    throw new Error(`Missing standalone node_modules: ${standaloneNodeModules}`);
  }
  // Stage outside any "node_modules" directory name so electron-builder never strips it
  fs.cpSync(standaloneNodeModules, depsStageDir, {
    recursive: true,
    dereference: true,
  });
  fs.cpSync(path.join(root, 'public'), path.join(appStageDir, 'public'), {recursive: true});
  fs.cpSync(
    path.join(root, '.next-desktop', 'static'),
    path.join(appStageDir, '.next-desktop', 'static'),
    {recursive: true},
  );

  // Bundle standalone Node.js runtime so packaged Electron app never relies on ELECTRON_RUN_AS_NODE
  const runtimeStageDir = path.join(stageDir, 'runtime');
  fs.mkdirSync(runtimeStageDir, {recursive: true});
  fs.copyFileSync(process.execPath, path.join(runtimeStageDir, 'node.exe'));

  console.log('=== [4/4] Packaging Electron Windows NSIS Installer (.exe) ===');
  runCmd('npx.cmd', ['electron-builder', '--config', 'electron-builder.yml', '--win', 'nsis']);

  // Verify bundled standalone runtime can resolve 'next' before declaring build success
  const unpackedStandalone = path.join(root, 'releases', 'electron', 'win-unpacked', 'resources', 'standalone');
  const unpackedNode = path.join(root, 'releases', 'electron', 'win-unpacked', 'resources', 'runtime', 'node.exe');
  const nextPkg = path.join(unpackedStandalone, 'node_modules', 'next', 'package.json');
  if (!fs.existsSync(nextPkg)) {
    throw new Error(`Packaged standalone is missing next module: ${nextPkg}`);
  }
  const verify = spawnSync(unpackedNode, ['-e', "console.log('Verified next:', require.resolve('next'))"], {
    cwd: unpackedStandalone,
    encoding: 'utf8',
  });
  if (verify.status !== 0) {
    throw new Error(`Bundled node.exe failed to resolve next:\n${verify.stderr || verify.stdout}`);
  }
  console.log(`✅ ${verify.stdout.trim()}`);

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const installerPath = path.join(root, 'releases', 'electron', `WorkWorkWork-Setup-${pkg.version}.exe`);
  if (fs.existsSync(installerPath)) {
    const mb = (fs.statSync(installerPath).size / (1024 * 1024)).toFixed(1);
    console.log(`\n✅ Build complete! Installer ready:\n   ${installerPath} (${mb} MB)`);
  }
}

main().catch(err => {
  console.error('❌ Electron build failed:', err);
  process.exit(1);
});
