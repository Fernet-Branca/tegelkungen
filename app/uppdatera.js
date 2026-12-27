// Frågorna till spelaren. Själva hämtningen ligger i update.js.
const { app, dialog, shell, clipboard, safeStorage, net } = require('electron');
const path = require('path'), fs = require('fs');
const { look, install, github } = require('./update.js');

const DIR = path.join(__dirname, '..');
const NEW_KEY = 'https://github.com/settings/personal-access-tokens/new';

module.exports = function updater(win) {
  const keyFile = () => path.join(app.getPath('userData'), 'github-nyckel');
  const noFile = () => path.join(app.getPath('userData'), 'fraga-inte-om-nyckel');
  const readKey = () => { try { return safeStorage.decryptString(fs.readFileSync(keyFile())); } catch { return ''; } };
  const ask = async o => (await dialog.showMessageBox(win, { type: 'question', title: 'Tegelkungen', noLink: true, ...o })).response;
  const say = (message, detail) => ask({ type: 'info', message, detail, buttons: ['OK'] });
  let busy = false;
  const version = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'version.json'), 'utf8')).version;

  // Behövs bara om GitHub nekar utan nyckel (privat lager eller för många frågor): Den klistras in från urklipp och sparas krypterad.
  async function connect() {
    for (;;) {
      const a = await ask({
        message: 'Vill du slå på automatiska uppdateringar?',
        detail: 'GitHub släpper inte in programmet utan en läsnyckel. Det görs en enda gång:\n\n1. Tryck "Öppna GitHub".\n2. Repository access: "Only select repositories", välj spelets lager.\n3. Permissions: lägg till "Contents" med "Read-only".\n4. Tryck "Generate token" och kopiera nyckeln.\n5. Gå tillbaka hit och tryck "Klistra in".',
        buttons: ['Öppna GitHub', 'Klistra in', 'Inte nu', 'Fråga inte igen'], cancelId: 2
      });
      if (a === 0) { shell.openExternal(NEW_KEY); continue; }
      if (a === 3) fs.writeFileSync(noFile(), '');
      if (a !== 1) return '';
      const key = String(await clipboard.readText()).trim(); // ger ett löfte i nya Electron
      if (!/^(github_pat_|ghp_)\w+$/.test(key)) { await say('Ingen nyckel i urklipp', 'Kopiera nyckeln på GitHub och försök igen.'); continue; }
      if (!safeStorage.isEncryptionAvailable()) { await say('Nyckeln kan inte sparas säkert på den här datorn'); return ''; }
      fs.writeFileSync(keyFile(), safeStorage.encryptString(key));
      await clipboard.clear();
      return key;
    }
  }

  /** asked: spelaren tryckte F9 och vill ha svar även när inget finns. */
  return async function check(asked) {
    if (busy) return; busy = true;
    try {
      const { repo, gren } = JSON.parse(fs.readFileSync(path.join(__dirname, 'kalla.json'), 'utf8'));
      const fetch = (u, o) => net.fetch(u, o);
      let get = github(fetch, repo, readKey()), found;
      try { found = await look(DIR, get, gren); }
      catch (e) {
        if (![401, 403, 404].includes(e.status)) throw e;
        if (!asked && fs.existsSync(noFile())) return;
        const key = await connect(); if (!key) return;
        asked = true; // nu väntar spelaren på svar
        get = github(fetch, repo, key);
        try { found = await look(DIR, get, gren); }
        catch (e2) { fs.rmSync(keyFile(), { force: true }); await say('Nyckeln fungerade inte', `${e2.message}. Kontrollera att den gäller spelets lager och har "Contents: Read-only".`); return; }
      }
      if (!found) { if (asked) await say('Du har den senaste versionen', `Version ${version()}.`); return; }
      const a = await ask({ message: 'Det finns en nyare version av spelet. Vill du uppdatera?', detail: `${found.nytt}\n\n${found.files.length} filer hämtas. Sparade spel påverkas inte.`, buttons: ['Uppdatera', 'Inte nu'], cancelId: 1 });
      if (a !== 0) return;
      try { await install(DIR, get, found, p => win.setProgressBar(p)); }
      catch (e) { await say('Uppdateringen gick inte igenom', `${e.message}. Den gamla versionen finns kvar.`); return; }
      finally { win.setProgressBar(-1); }
      // byter spelet version av programfönstret måste startfilen köras en gång
      const bat = fs.readFileSync(path.join(DIR, 'Starta spelet.bat'), 'latin1').match(/set "EVER=([\d.]+)"/);
      if (bat && bat[1] !== process.versions.electron) { await say('Uppdateringen är klar', 'Starta nästa gång med "Starta spelet.bat", så hämtas det nya programfönstret.'); app.quit(); return; }
      await say('Uppdateringen är klar', 'Spelet startas om.');
      app.relaunch(); app.quit();
    } catch (e) { console.error(e); if (asked) await say('Kunde inte söka efter uppdateringar', e.message); }
    finally { busy = false; }
  };
};
