'use strict';

/**
 * Main-process interface language.
 *
 * The renderer owns the language setting (renderer/core/i18n.js); it tells the
 * main process with `language-set`, and the value is mirrored into
 * cleanmusic-config.json so dialogs that appear before the renderer is ready
 * (file pickers, tray, update notification) already use the right language.
 *
 * Only strings that the main process shows itself live here – the renderer
 * catalogs stay the single source for the UI. German is the source language;
 * English falls back to German per key. Tested in test/main-i18n.test.js.
 */

const LANGS = ['de', 'en'];
const DEFAULT_LANG = 'de';

const STRINGS = {
  de: {
    'net.offline': 'Keine Verbindung (Internet oder DNS). Bitte gleich erneut versuchen.',
    'net.timeout': 'Zeitüberschreitung – der Dienst antwortet gerade nicht.',

    'dialog.chooseMusicFolder': 'Musikordner auswählen',
    'dialog.chooseBackgroundVideo': 'Eigenes Hintergrundvideo auswählen',
    'dialog.chooseLyricsPhotos': 'Ordner mit Bildern für den Songtext auswählen',
    'dialog.chooseSpotifyFile': 'Spotify-Playlist-Datei auswählen',
    'dialog.saveBackup': 'CleanMusic-Daten sichern',
    'dialog.saveCredits': 'Video-Credits speichern',
    'dialog.exportPlaylist': 'Playlist exportieren',
    'dialog.saveLyrics': 'Songtext als LRC speichern',
    'dialog.openLyrics': 'Songtext-Datei (LRC) öffnen',
    'dialog.textFiles': 'Textdateien',
    'dialog.openBackup': 'CleanMusic-Backup öffnen',
    'dialog.chooseBackupFolder': 'Ordner für automatische Backups auswählen',
    'dialog.saveReviewImage': 'Rückblick als Bild speichern',
    'dialog.chooseFolder': 'Ordner auswählen',
    'dialog.chooseFile': 'Datei auswählen',
    'dialog.addPluginFile': 'Plugin-Datei hinzufügen',
    'dialog.jsFiles': 'JavaScript-Dateien',
    'dialog.overwritePluginTitle': 'Plugin-Datei überschreiben?',
    'dialog.overwritePluginMessage': '„{name}“ liegt bereits im Plugin-Ordner.',
    'dialog.overwritePluginDetail':
      'Möchtest du die Datei überschreiben? Das Plugin wird danach ausgeschaltet.',
    'dialog.cancel': 'Abbrechen',
    'dialog.overwrite': 'Überschreiben',
    'dialog.pluginAlreadyThere': 'Diese Datei liegt bereits im Plugin-Ordner.',
    'dialog.pluginFolderFailed': 'Plugin-Ordner konnte nicht angelegt werden: {message}',
    'dialog.pluginCopyFailed': 'Plugin-Datei konnte nicht kopiert werden: {message}',

    'tray.nothing': 'Nichts ausgewählt',
    'tray.mini': 'Mini-Player öffnen',
    'tray.pause': 'Pause',
    'tray.play': 'Abspielen',
    'tray.next': 'Nächster Titel',
    'tray.previous': 'Vorheriger Titel',
    'tray.open': 'CleanMusic öffnen',
    'tray.quit': 'Beenden',

    'spotify.format': 'Spotify hat das Format geändert – bitte den Datei-Import nutzen.',
    'spotify.limit2000': 'Import auf 2000 Titel begrenzt.',
    'spotify.limitLink': 'Spotify zeigt über den Link nur 100 Titel – für alle den Datei-Import nutzen.',
    'spotify.needLink': 'Bitte einen öffentlichen Spotify-Playlist-Link oder eine spotify:playlist-URI einfügen.',
    'spotify.redirect': 'Spotify hat auf eine nicht erlaubte Adresse weitergeleitet.',
    'spotify.timeout': 'Zeitüberschreitung – Spotify antwortet gerade nicht.',
    'spotify.bigResponse': 'Die Spotify-Antwort ist größer als 5 MB.',
    'spotify.csvEmpty': 'Die CSV-Datei enthält keine Titel.',
    'spotify.csvHeader': 'CSV-Kopfzeile nicht erkannt. Benötigt werden Titel- und Artist-Spalten.',
    'spotify.csvNoTracks': 'In der CSV-Datei wurden keine gültigen Titel gefunden.',
    'spotify.jsonInvalid': 'Die JSON-Datei ist ungültig.',
    'spotify.jsonFormat': 'Das Spotify-Datenexport-Format wurde nicht erkannt.',
    'spotify.exportEmpty': 'Im Spotify-Datenexport wurden keine Titel gefunden.',
    'spotify.totalLimit': 'Import auf insgesamt 2000 Titel begrenzt.',
    'spotify.defaultPlaylist': 'Spotify-Playlist',

    'files.tooLarge300': 'Die Hintergrunddatei darf höchstens 300 MB groß sein.',
    'files.tooLarge10': 'Die Datei ist größer als 10 MB.',
    'files.pickCsvJson': 'Bitte eine CSV- oder JSON-Datei auswählen.',
    'files.invalidTracks': 'Ungültige Titelliste.',
    'files.invalidPlaylist': 'Ungültige Playlist',
    'files.notAvailable': 'Nicht verfügbar.',
    'files.notAFolder': 'Das ist kein Ordner.',
    'files.tooManyFolders': 'Höchstens {count} Bilder-Ordner. Bitte zuerst einen entfernen.',
    'files.noImages': 'In diesem Ordner liegen keine Bilder (PNG, JPG, WebP, GIF).',
    'files.tooLarge': 'Datei zu groß',

    'openverse.limit':
      'Openverse-Limit erreicht (ohne Konto ca. 200 Anfragen am Tag). Später erneut versuchen.',

    'freeaudio.challenge': 'Openverse ist gerade durch eine Schutzabfrage blockiert.',

    'download.sourceNotAllowed': 'Diese Quelle ist für Downloads nicht freigegeben.',
    'download.licenseNotAllowed': 'Nur CC0, CC BY und Public Domain können heruntergeladen werden.',
    'download.failed': 'Download fehlgeschlagen: {message}',

    'credits.invalid': 'Keine Credits oder Datei größer als 1 MB.',
    'credits.target': 'Das Ziel muss als .txt im Cutting-Ordner bleiben.',
    'credits.saveFailed': 'Credits konnten nicht gespeichert werden.',

    'backup.invalid': 'Ungültige Sicherung',
    'backup.invalidPayload': 'Ungültige Daten',
    'backup.invalidData': 'Ungültige Backup-Daten oder Ordner.',
    'backup.notFolder': 'Der Backup-Pfad ist kein Ordner.',

    'export.badFormat': 'Unbekanntes Export-Format.',
    'export.empty': 'Die Liste ist leer.',
    'export.tooLarge': 'Die Liste ist zu groß zum Exportieren (max. 5 MB).',
    'export.wrongExtension': 'Die Datei muss die passende Endung haben (.m3u8, .csv oder .json).',

    'png.invalid': 'Ungültiges PNG oder Datei größer als 15 MB.',

    'tv.portFailed': 'Der Port konnte nicht geöffnet werden.',
    'tv.needLink': 'Bitte den vollständigen TV-Link einfügen (http://IP:Port/?k=…).',
    'tv.tooMuch': 'Zu viele Daten für den Fernseher.',
    'tv.invalidLink': 'Der TV-Link ist ungültig. Am Fernseher einen neuen Link erzeugen.',

    'plugin.badSelection': 'Ungültige Dateiauswahl.',
    'plugin.badName': 'Wähle eine .js-Datei mit einem gültigen Plugin-Dateinamen.',
    'plugin.fileGone': 'Die ausgewählte Datei ist nicht mehr verfügbar.',
    'plugin.notFile': 'Die Auswahl ist keine reguläre Datei.',
    'plugin.apiUnsupported': 'Nicht unterstützte Plugin-API (erwartet apiVersion 1, 2 oder 3)',

    'files.onlyFolders': 'Nur Ordner können geöffnet werden.',

    'cut.license': 'Nur CC0, CC BY und Public Domain können als Ausschnitt gespeichert werden.',
    'cut.exportLicense': 'Nur CC0, CC BY und Public Domain können exportiert werden.',
    'cut.invalidAudio': 'Ungültige Audiodaten.',
    'cut.waveTooLarge': 'Datei zu groß für die Wellenform',
    'cut.timeout': 'Zeitüberschreitung',
    'cut.playlistTimeout': 'Zeitüberschreitung beim Lesen der Playlist',

    'pluginDownload.noLicense': 'Keine Creative-Commons-Lizenz bestätigt – Datei verworfen.',
    'pluginDownload.creditNote':
      'Hinweis: Die Lizenzangabe stammt vom Uploader. Content-ID-Ansprüche sind trotzdem möglich.',

    'artist.noName': 'Kein Künstler angegeben.',
    'artist.notFound': 'Künstler nicht gefunden.',

    'thumbar.previous': 'Zurück',
    'thumbar.next': 'Weiter',

    'creator.noteFile': 'Datei: {name}',
    'creator.noteSource': 'Quelle: {service} ({site})',
    'creator.noteDownloaded':
      'Heruntergeladen mit CleanMusic über dein {service}-Konto am {date}.',
    'creator.noteLicense':
      'Lizenz: Die Nutzung ist über dein {service}-Abo lizenziert – es gelten dessen Nutzungsbedingungen.',
    'creator.noteImportant1':
      'Wichtig: Kanäle (YouTube, Twitch, …) ggf. im Konto des Dienstes verknüpfen bzw. freischalten,',
    'creator.noteImportant2':
      'damit es keine Copyright-Meldungen gibt. Ohne aktives Abo endet die Lizenz für neue Projekte.',

    'update.notifyTitle': 'CleanMusic {version} ist da',
    'update.notifyBody': 'Klicke hier, um CleanMusic zu öffnen und das Update anzusehen.',
    'update.timeout': 'Zeitüberschreitung',
    'update.checkFailed': 'Update-Prüfung fehlgeschlagen: {message}',
    'update.alreadyRunning': 'Diese Version läuft bereits.',
    'update.unexpectedAddress': 'Unerwartete Download-Adresse',
    'update.fileTooLarge': 'Datei zu groß',
    'update.incomplete': 'Download unvollständig',
    'update.checksum': 'Prüfsumme stimmt nicht – Datei verworfen',
    'update.connectionStuck': 'Zeitüberschreitung – Verbindung hängt',
    'update.downloadFailed': 'Download fehlgeschlagen: {reason}',
    'update.installFailed': 'Installer startet nicht: {message}',
  },
  en: {
    'net.offline': 'No connection (internet or DNS). Please try again shortly.',
    'net.timeout': 'Timed out – the service is not responding right now.',

    'dialog.chooseMusicFolder': 'Choose music folder',
    'dialog.chooseBackgroundVideo': 'Choose your own background video',
    'dialog.chooseLyricsPhotos': 'Choose a folder with pictures for the lyrics',
    'dialog.chooseSpotifyFile': 'Choose Spotify playlist file',
    'dialog.saveBackup': 'Save CleanMusic data',
    'dialog.saveCredits': 'Save video credits',
    'dialog.exportPlaylist': 'Export playlist',
    'dialog.saveLyrics': 'Save lyrics as LRC',
    'dialog.openLyrics': 'Open lyrics file (LRC)',
    'dialog.textFiles': 'Text files',
    'dialog.openBackup': 'Open CleanMusic backup',
    'dialog.chooseBackupFolder': 'Choose folder for automatic backups',
    'dialog.saveReviewImage': 'Save recap as image',
    'dialog.chooseFolder': 'Choose folder',
    'dialog.chooseFile': 'Choose file',
    'dialog.addPluginFile': 'Add plugin file',
    'dialog.jsFiles': 'JavaScript files',
    'dialog.overwritePluginTitle': 'Overwrite plugin file?',
    'dialog.overwritePluginMessage': '“{name}” is already in the plugin folder.',
    'dialog.overwritePluginDetail':
      'Do you want to overwrite the file? The plugin will be switched off afterwards.',
    'dialog.cancel': 'Cancel',
    'dialog.overwrite': 'Overwrite',
    'dialog.pluginAlreadyThere': 'This file is already in the plugin folder.',
    'dialog.pluginFolderFailed': 'The plugin folder could not be created: {message}',
    'dialog.pluginCopyFailed': 'The plugin file could not be copied: {message}',

    'tray.nothing': 'Nothing selected',
    'tray.mini': 'Open mini player',
    'tray.pause': 'Pause',
    'tray.play': 'Play',
    'tray.next': 'Next track',
    'tray.previous': 'Previous track',
    'tray.open': 'Open CleanMusic',
    'tray.quit': 'Quit',

    'spotify.format': 'Spotify changed its format – please use the file import.',
    'spotify.limit2000': 'Import limited to 2000 tracks.',
    'spotify.limitLink': 'Spotify only shows 100 tracks via the link – use the file import for all of them.',
    'spotify.needLink': 'Please paste a public Spotify playlist link or a spotify:playlist URI.',
    'spotify.redirect': 'Spotify redirected to a disallowed address.',
    'spotify.timeout': 'Timed out – Spotify is not responding right now.',
    'spotify.bigResponse': 'The Spotify response is larger than 5 MB.',
    'spotify.csvEmpty': 'The CSV file contains no tracks.',
    'spotify.csvHeader': 'CSV header not recognised. Title and artist columns are required.',
    'spotify.csvNoTracks': 'No valid tracks were found in the CSV file.',
    'spotify.jsonInvalid': 'The JSON file is invalid.',
    'spotify.jsonFormat': 'The Spotify data export format was not recognised.',
    'spotify.exportEmpty': 'No tracks were found in the Spotify data export.',
    'spotify.totalLimit': 'Import limited to 2000 tracks in total.',
    'spotify.defaultPlaylist': 'Spotify playlist',

    'files.tooLarge300': 'The background file may be at most 300 MB.',
    'files.tooLarge10': 'The file is larger than 10 MB.',
    'files.pickCsvJson': 'Please choose a CSV or JSON file.',
    'files.invalidTracks': 'Invalid track list.',
    'files.invalidPlaylist': 'Invalid playlist',
    'files.notAvailable': 'Not available.',
    'files.notAFolder': 'That is not a folder.',
    'files.tooManyFolders': 'At most {count} picture folders. Remove one first.',
    'files.noImages': 'There are no pictures in that folder (PNG, JPG, WebP, GIF).',
    'files.tooLarge': 'File too large',

    'openverse.limit': 'Openverse limit reached (about 200 requests a day without an account). Try again later.',

    'freeaudio.challenge': 'Openverse is currently blocked by a protection challenge.',

    'download.sourceNotAllowed': 'This source is not allowed for downloads.',
    'download.licenseNotAllowed': 'Only CC0, CC BY and public domain tracks can be downloaded.',
    'download.failed': 'Download failed: {message}',

    'credits.invalid': 'No credits or file larger than 1 MB.',
    'credits.target': 'The target must stay a .txt inside the cutting folder.',
    'credits.saveFailed': 'Credits could not be saved.',

    'backup.invalid': 'Invalid backup',
    'backup.invalidPayload': 'Invalid data',
    'backup.invalidData': 'Invalid backup data or folder.',
    'backup.notFolder': 'The backup path is not a folder.',

    'export.badFormat': 'Unknown export format.',
    'export.empty': 'The list is empty.',
    'export.tooLarge': 'The list is too large to export (max. 5 MB).',
    'export.wrongExtension': 'The file needs the matching extension (.m3u8, .csv or .json).',

    'png.invalid': 'Invalid PNG or file larger than 15 MB.',

    'tv.portFailed': 'The port could not be opened.',
    'tv.needLink': 'Please paste the complete TV link (http://IP:port/?k=…).',
    'tv.tooMuch': 'Too much data for the TV.',
    'tv.invalidLink': 'The TV link is invalid. Create a new link on the TV.',

    'plugin.badSelection': 'Invalid file selection.',
    'plugin.badName': 'Choose a .js file with a valid plugin file name.',
    'plugin.fileGone': 'The selected file is no longer available.',
    'plugin.notFile': 'The selection is not a regular file.',
    'plugin.apiUnsupported': 'Unsupported plugin API (expected apiVersion 1, 2 or 3)',

    'files.onlyFolders': 'Only folders can be opened.',

    'cut.license': 'Only CC0, CC BY and public domain tracks can be saved as a selection.',
    'cut.exportLicense': 'Only CC0, CC BY and public domain tracks can be exported.',
    'cut.invalidAudio': 'Invalid audio data.',
    'cut.waveTooLarge': 'File too large for the waveform',
    'cut.timeout': 'Timeout',
    'cut.playlistTimeout': 'Timed out while reading the playlist',

    'pluginDownload.noLicense': 'No Creative Commons licence confirmed – file discarded.',
    'pluginDownload.creditNote':
      'Note: the licence information comes from the uploader. Content ID claims are still possible.',

    'artist.noName': 'No artist given.',
    'artist.notFound': 'Artist not found.',

    'thumbar.previous': 'Previous',
    'thumbar.next': 'Next',

    'creator.noteFile': 'File: {name}',
    'creator.noteSource': 'Source: {service} ({site})',
    'creator.noteDownloaded': 'Downloaded with CleanMusic via your {service} account on {date}.',
    'creator.noteLicense':
      'Licence: use is licensed through your {service} subscription – its terms apply.',
    'creator.noteImportant1':
      'Important: link or whitelist your channels (YouTube, Twitch, …) in the service account if needed',
    'creator.noteImportant2':
      'so there are no copyright claims. Without an active subscription the licence ends for new projects.',

    'update.notifyTitle': 'CleanMusic {version} is here',
    'update.notifyBody': 'Click here to open CleanMusic and see the update.',
    'update.timeout': 'Timeout',
    'update.checkFailed': 'Update check failed: {message}',
    'update.alreadyRunning': 'This version is already running.',
    'update.unexpectedAddress': 'Unexpected download address',
    'update.fileTooLarge': 'File too large',
    'update.incomplete': 'Download incomplete',
    'update.checksum': 'Checksum mismatch – file discarded',
    'update.connectionStuck': 'Timeout – connection is stuck',
    'update.downloadFailed': 'Download failed: {reason}',
    'update.installFailed': 'Installer does not start: {message}',
  },
};

let lang = DEFAULT_LANG;

function normalize(value) {
  const raw = String(value == null ? '' : value).trim().toLowerCase();
  if (LANGS.includes(raw)) return raw;
  if (raw.startsWith('en')) return 'en';
  if (raw.startsWith('de')) return 'de';
  return DEFAULT_LANG;
}

function setLanguage(value) {
  lang = normalize(value);
  return lang;
}

function language() {
  return lang;
}

/** Replace {name} placeholders; unknown placeholders stay as they are. */
function fill(template, params) {
  if (!params || typeof params !== 'object') return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  );
}

function t(key, params) {
  const name = String(key || '');
  const text =
    (lang === 'en' && typeof STRINGS.en[name] === 'string' ? STRINGS.en[name] : undefined) ??
    (typeof STRINGS.de[name] === 'string' ? STRINGS.de[name] : '');
  return text ? fill(text, params) : name;
}

module.exports = { LANGS, DEFAULT_LANG, normalize, setLanguage, language, t, STRINGS };
