# Sporthalle Sandbox

3D-First-Person-Sporthalle im Browser (Three.js + cannon-es). Läuft komplett offline, alle Texturen und Sounds werden prozedural erzeugt.

## Starten
Die Dateien nutzen ES-Module und müssen über einen kleinen Webserver geladen werden (nicht per Doppelklick auf index.html):

- Windows: `start.bat` doppelklicken, dann http://localhost:8000 öffnen
- sonst: `python3 -m http.server 8000` im Projektordner
- iPad: Server am PC starten und `http://<PC-IP>:8000` öffnen, oder den Ordner auf GitHub Pages legen

## Steuerung
| PC | |
|---|---|
| WASD / Shift | Gehen / Laufen |
| Leertaste | Springen (auf Matten federnd, gehalten = höher) |
| Linksklick (halten) | Greifen und Ziehen, Tor öffnen/schließen, Ball aufnehmen |
| R / Mausrad | gehaltenes Objekt drehen |
| Rechtsklick halten | Ball: zielen und aufladen, loslassen = werfen |
| Klick auf Bodenläufer | aus- bzw. aufrollen |
| 1 2 3 4 (F) | Rolle, Rad, Handstand, Salto (nur auf Matte/Läufer) |
| G / E | loslassen / Tor betätigen |

iPad: linker Daumen = Joystick, rechte Seite wischen = umsehen, Symbole unten rechts erscheinen nur bei Bedarf.

## Aufbau
```
index.html            Einstieg, HUD, Touch-Oberfläche
js/config.js          Maße (Halle 40x20 m Spielfeld, Decke 8,5 m), Spielerwerte
js/textures.js        Prozedurale Texturen: Boden mit Linien (Handball, Volleyball, Basketball, Badminton), Wände, Matten, Bälle
js/phys-defs.js       Physik (cannon-es): Materialien, Körper, Lenkrollen-Modell der Wagen
js/hall.js            Halle, Oberlichter, Beleuchtung, Geräteräume, Sektionaltore
js/equipment.js       Matten, Mattenwagen, Ballwagen, Bälle, Bodenläufer, Sprungkasten, Tore + Bestückung
js/avatar.js          Sichtbarer Körper mit Zwei-Knochen-IK für Arme und Beine
js/player.js          Bewegung, federnde Matten, Turnübungen, Kamera-Rig
js/interaction.js     Greifen/Ziehen, Drehen, Ballwurf mit Flugbahn, Ausrollen
js/input.js           Tastatur/Maus und Touch
js/audio.js           Prozedurale 3D-Sounds
vendor/               three.js 0.187 und cannon-es (lokal eingebunden)
tests/                Physik- und Browsertests (node tests/cart.test.mjs)
```
