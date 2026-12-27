const SCREEN = `
; C = kolumna, D = wiersz, wynik w X (psuje A)
adres:  MOV X, EKRAN
        MOV A, D
        SHL A
        SHL A
        SHL A
        ADD X, A        ; 4 razy wiersz*8 = wiersz*32
        ADD X, A
        ADD X, A
        ADD X, A
        ADD X, C
        RET

czysc:  MOV X, EKRAN
czysc2: MOV [X], 0
        INC X
        CMP X, EKRAN+1024
        JNZ czysc2
        RET
`;

export const PROGRAMS = [
  { id: 'witaj', title: 'Witaj', src: `; Pierwszy program: wypisz tekst znak po znaku.
; Uruchom go, a potem przejdź krokami i patrz na rejestry.

        MOV X, tekst    ; X wskazuje na pierwszy znak
petla:  MOV A, [X]      ; wczytaj znak z pamięci
        CMP A, 0        ; zero kończy tekst
        JZ  koniec
        OUT A
        INC X
        JMP petla
koniec: HLT

tekst:  DB "Witaj w Osemce!", 10
        DB "Zmien ten tekst i uruchom ponownie.", 0
` },
  { id: 'plazma', title: 'Plazma', src: `; Kolor piksela to (wiersz XOR kolumna + czas) / 4.
EKRAN = 0xF000

klatka: MOV X, EKRAN
        MOV B, 0        ; wiersz
wiersz: MOV C, 0        ; kolumna
kol:    MOV A, B
        XOR A, C
        ADD A, D        ; D = czas
        SHR A
        SHR A
        AND A, 15       ; 16 kolorów
        MOV [X], A
        INC X
        INC C
        CMP C, 32
        JNZ kol
        INC B
        CMP B, 32
        JNZ wiersz
        INC D
        WAIT            ; poczekaj na następną klatkę
        JMP klatka
` },
  { id: 'waz', title: 'Wąż', src: `; Wąż. Sterowanie strzałkami, zderzenie z ogonem kończy grę.
EKRAN   = 0xF000
KLAWISZ = 0xFF00        ; 1 góra, 2 prawo, 3 dół, 4 lewo
CIALO_X = 0x8000        ; bufor cykliczny na 256 segmentów
CIALO_Y = 0x8100
WAZ     = 5
JABLKO  = 8

start:  CALL czysc
        MOV [KLAWISZ], 0
        MOV [kier], 2
        MOV [glowa], 0
        MOV [ogon], 0
        MOV [rosnij], 3
        MOV [gx], 8
        MOV [gy], 16
        MOV [CIALO_X], 8
        MOV [CIALO_Y], 16
        CALL owoc

petla:  MOV B, 6        ; ruch co 6 klatek
czekaj: WAIT
        DEC B
        JNZ czekaj

        MOV A, [KLAWISZ]
        CMP A, 0
        JZ  ruch
        CMP A, 5
        JNC ruch        ; to nie strzałka
        MOV B, [kier]
        SUB B, A
        CMP B, 2        ; nie wolno zawrócić w miejscu
        JZ  ruch
        CMP B, 254
        JZ  ruch
        MOV [kier], A

ruch:   MOV C, [gx]
        MOV D, [gy]
        MOV A, [kier]
        CMP A, 1
        JNZ r2
        DEC D
r2:     CMP A, 2
        JNZ r3
        INC C
r3:     CMP A, 3
        JNZ r4
        INC D
r4:     CMP A, 4
        JNZ r5
        DEC C
r5:     AND C, 31       ; za krawędzią wracamy z drugiej strony
        AND D, 31
        MOV [gx], C
        MOV [gy], D
        CALL adres
        MOV A, [X]
        CMP A, WAZ
        JZ  koniec
        CMP A, JABLKO
        JNZ rysuj
        MOV A, [rosnij]
        ADD A, 2
        MOV [rosnij], A
        PUSH X
        CALL owoc
        POP X

rysuj:  MOV [X], WAZ
        MOV A, [glowa]  ; dopisz głowę do bufora
        INC A
        MOV [glowa], A
        MOV Y, CIALO_X
        ADD Y, A
        MOV C, [gx]
        MOV [Y], C
        ADD Y, 256
        MOV D, [gy]
        MOV [Y], D

        MOV A, [rosnij]
        CMP A, 0
        JZ  skroc
        DEC A
        MOV [rosnij], A
        JMP petla

skroc:  MOV A, [ogon]   ; zmaż ostatni segment
        MOV Y, CIALO_X
        ADD Y, A
        MOV C, [Y]
        ADD Y, 256
        MOV D, [Y]
        INC A
        MOV [ogon], A
        CALL adres
        MOV [X], 0
        JMP petla

koniec: MOV [X], 7
        MOV [KLAWISZ], 0
        MOV X, przegr
napis:  MOV A, [X]
        CMP A, 0
        JZ  nowa
        OUT A
        INC X
        JMP napis
nowa:   WAIT
        MOV A, [KLAWISZ]
        CMP A, 0
        JZ  nowa
        JMP start

owoc:   RND C
        RND D
        AND C, 31
        AND D, 31
        CALL adres
        MOV A, [X]
        CMP A, 0
        JNZ owoc        ; zajęte, losuj dalej
        MOV [X], JABLKO
        RET
${SCREEN}
kier:   DB 0
glowa:  DB 0
ogon:   DB 0
rosnij: DB 0
gx:     DB 0
gy:     DB 0
przegr: DB "Koniec gry. Nacisnij strzalke.", 10, 0
` },
  { id: 'zycie', title: 'Gra w życie', src: `; Gra w życie Conwaya. Dowolny klawisz losuje nową planszę.
EKRAN   = 0xF000
KLAWISZ = 0xFF00
PLANSZA = 0x9000        ; wokół są zera, więc brzegi są martwe
NOWA    = 0xA000

start:  MOV [KLAWISZ], 0
        MOV X, PLANSZA
losuj:  RND A
        AND A, 3
        JZ  zywa
        MOV [X], 0
        JMP nast
zywa:   MOV [X], 1
nast:   INC X
        CMP X, PLANSZA+1024
        JNZ losuj

pokaz:  MOV X, PLANSZA
        MOV Y, EKRAN
pok2:   MOV A, [X]
        MUL A, 11       ; żywe komórki są zielone
        MOV [Y], A
        INC X
        INC Y
        CMP X, PLANSZA+1024
        JNZ pok2
        MOV B, 5
pauza:  WAIT
        DEC B
        JNZ pauza
        MOV A, [KLAWISZ]
        CMP A, 0
        JNZ start

        MOV X, PLANSZA
        MOV Y, NOWA
kom:    MOV A, [X-33]   ; policz ośmiu sąsiadów
        ADD A, [X-32]
        ADD A, [X-31]
        ADD A, [X-1]
        ADD A, [X+1]
        ADD A, [X+31]
        ADD A, [X+32]
        ADD A, [X+33]
        CMP A, 3
        JZ  tak
        CMP A, 2
        JNZ nie
        MOV A, [X]      ; dwóch sąsiadów: bez zmian
        JMP zapisz
tak:    MOV A, 1
        JMP zapisz
nie:    MOV A, 0
zapisz: MOV [Y], A
        INC X
        INC Y
        CMP X, PLANSZA+1024
        JNZ kom

        MOV X, NOWA
        MOV Y, PLANSZA
kopia:  MOV A, [X]
        MOV [Y], A
        INC X
        INC Y
        CMP X, NOWA+1024
        JNZ kopia
        JMP pokaz
` },
  { id: 'piasek', title: 'Piasek', src: `; Ziarna spadają, a gdy nie mogą, zsuwają się na boki.
; Strzałki w lewo i w prawo przesuwają źródło.
EKRAN   = 0xF000
KLAWISZ = 0xFF00

start:  CALL czysc
        MOV B, 16       ; kolumna źródła
        MOV D, 0        ; licznik klatek

klatka: MOV A, [KLAWISZ]
        CMP A, 2
        JNZ k1
        INC B
k1:     CMP A, 4
        JNZ k2
        DEC B
k2:     MOV [KLAWISZ], 0
        AND B, 31

        MOV X, EKRAN+991 ; od przedostatniego wiersza w górę
ziarno: MOV A, [X]
        CMP A, 0
        JZ  dalej
        MOV C, [X+32]
        CMP C, 0
        JNZ bok
        MOV [X+32], A
        MOV [X], 0
        JMP dalej
bok:    MOV C, [X+31]
        CMP C, 0
        JNZ bok2
        MOV [X+31], A
        MOV [X], 0
        JMP dalej
bok2:   MOV C, [X+33]
        CMP C, 0
        JNZ dalej
        MOV [X+33], A
        MOV [X], 0
dalej:  DEC X
        CMP X, EKRAN-1
        JNZ ziarno

        MOV X, EKRAN
        ADD X, B
        MOV A, [X]
        CMP A, 0
        JNZ start       ; zasypane, zacznij od nowa
        MOV A, D        ; kolor zmienia się co 32 klatki
        SHR A
        SHR A
        SHR A
        SHR A
        SHR A
        ADD A, 6
        MOV [X], A
        INC D
        WAIT
        JMP klatka
${SCREEN}` },
  { id: 'pierwsze', title: 'Liczby pierwsze', src: `; Sito Eratostenesa dla liczb od 2 do 255.

        MOV B, 2
szukaj: MOV X, sito
        ADD X, B
        MOV A, [X]
        CMP A, 0
        JNZ dalej       ; skreślona, więc złożona
        MOV A, B
        CALL liczba
        OUT ' '
        MOV C, B
skresl: ADD C, B        ; skreśl wielokrotności
        JC  dalej       ; wyszliśmy poza 255
        MOV X, sito
        ADD X, C
        MOV [X], 1
        JMP skresl
dalej:  INC B
        JNZ szukaj      ; po 255 rejestr wraca do zera
        HLT

; wypisz A dziesiętnie
liczba: PUSH C
        PUSH D
        MOV D, 0
        MOV C, A
        DIV C, 100
        JZ  dzies
        MOV D, 1
        ADD C, '0'
        OUT C
dzies:  MOV C, A
        MOD C, 100
        DIV C, 10
        JNZ pisz
        CMP D, 0
        JZ  jedn        ; bez zer na początku
pisz:   ADD C, '0'
        OUT C
jedn:   MOV C, A
        MOD C, 10
        ADD C, '0'
        OUT C
        POP D
        POP C
        RET

sito:   DS 256
` },
];
