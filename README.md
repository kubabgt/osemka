# 🖥️ Ósemka

Cały ośmiobitowy komputer w przeglądarce: wymyślony procesor, asembler, debuger i ekran 32×32 w 16 kolorach. Dobre, żeby wreszcie załapać, po co jest stos i co robią flagi.

### 👉 [Uruchom Ósemkę](https://kubabgt.github.io/osemka/)

![Program Piasek: po lewej kod, w środku ekran, po prawej rejestry i pamięć](img/zrzut.jpg)

## ✨ Co tu jest

- edytor z kolorowaniem i błędami, które pokazują konkretny wiersz
- praca krokowa, pułapki, podgląd rejestrów, flag i pamięci
- tempo od 6 rozkazów na sekundę do pełnej prędkości
- sześć gotowych programów do rozbebeszenia: Witaj, Plazma, Wąż, Gra w życie, Piasek i Liczby pierwsze
- link, w którym jest cały Twój program

## 🤓 Jak to działa (w skrócie)

Procesor ma rejestry A–D, wskaźniki X i Y, stos, flagi i 64 KB pamięci. Asembler czyta kod dwa razy: najpierw zbiera etykiety, potem robi z tego bajty.

Wszystkie rozkazy są opisane w jednym miejscu, na liście `FORMS` w `cpu.js`. Korzysta z niej i procesor, i asembler, więc nie da się poprawić jednego, a zapomnieć o drugim.

Testy odpalają wszystkie przykładowe programy. W Węża gra bot i sprawdza, czy wąż rośnie.

## 📁 Co jest w folderach

| Gdzie | Co tam jest |
| --- | --- |
| `js/cpu.js` | procesor i lista rozkazów |
| `js/asm.js` | asembler |
| `js/programs.js` | przykładowe programy |
| `js/app.js` | edytor, debuger i ekran |
| `test/` | testy procesora i programów |
| `css/` | wygląd strony |
| `img/` | zrzuty do tego README |
| `index.html` | strona, od niej wszystko startuje |

## 🚀 Jak odpalić u siebie

Nic nie trzeba instalować ani budować, wystarczy zwykły serwer plików:

```
python -m http.server
```

i wchodzisz na http://localhost:8000. Testy (potrzebny Node): `npm test`.
