# Devil's Stone 2 (3D)

Devil's Stone / Velnio Akmuo originalaus žaidimo 3D tęsinys – kuriamas
visiškai atskirai nuo pagrindinio 2D žaidimo (devilsstone.com).

Technologijos: [Three.js](https://threejs.org/) (ES moduliai per CDN
importmap, be build žingsnio), paprastas low-poly stilius, trečio asmens
kamera (WoW/Fortnite stiliaus).

## Vystymas

Jokio build žingsnio nereikia – tai paprasti statiniai failai. Atsidaryk
`index.html` per bet kurį lokalų HTTP serverį (ES moduliams reikia
http(s), ne `file://`), pvz.:

```
python3 -m http.server 8080
```

ir atsidaryk `http://localhost:8080/`.

## Valdymas (dabartinis prototipas)

- **WASD** — judėjimas (santykinai su kameros kryptimi)
- **Shift** — bėgimas
- **Tarpas** — šokimas
- **Dešinysis pelės mygtukas (laikyti) + pelė** — kameros sukimas
- **Pelės ratukas** — priartinimas/nutolinimas
