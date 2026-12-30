// Liederbuch: freie Lieder (gemeinfrei / Volkslieder) und eigene Übungen,
// Griffbilder, leichteste Tonart und Kapo-Tipp
(function () {
  const S = {};

  // Schreibweise: Ton+Oktave[:Dauer in Schlägen][@Saite 0=tiefe E], "r" = Pause,
  // "E2+B2:.5" = mehrere Töne gleichzeitig, "|" = Taktstrich (jeder Takt = 4 Schläge)
  S.SONGS = [
    { id: 'entchen', cat: 'Kinderlieder & Feste', title: 'Alle meine Entchen', by: 'Volkslied', bpm: 100, level: 1,
      mel: 'C4 D4 E4 F4 | G4:2 G4:2 | A4 A4 A4 A4 | G4:4 | A4 A4 A4 A4 | G4:4 | F4 F4 F4 F4 | E4:2 E4:2 | D4 D4 D4 D4 | C4:4',
      chords: 'C C F C F C F C G C', tags: 'kinderlied anfaenger' },
    { id: 'haenschen', cat: 'Kinderlieder & Feste', title: 'Hänschen klein', by: 'Volkslied', bpm: 110, level: 1,
      mel: 'G4 E4 E4:2 | F4 D4 D4:2 | C4 D4 E4 F4 | G4 G4 G4:2 | G4 E4 E4:2 | F4 D4 D4:2 | C4 E4 G4 G4 | C4:4 | D4 D4 D4 D4 | D4 E4 F4:2 | E4 E4 E4 E4 | E4 F4 G4:2 | G4 E4 E4:2 | F4 D4 D4:2 | C4 E4 G4 G4 | C4:4',
      chords: 'C G C C C G C C G G C C C G C C', tags: 'kinderlied anfaenger' },
    { id: 'jakob', cat: 'Kinderlieder & Feste', title: 'Bruder Jakob', by: 'Volkslied (Frère Jacques)', bpm: 100, level: 1,
      mel: 'C4 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4:2 | E4 F4 G4:2 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | C4 G3 C4:2 | C4 G3 C4:2',
      chords: 'C C C C C C C C', tags: 'kanon kinderlied frere jacques anfaenger' },
    { id: 'twinkle', cat: 'Weihnachten', title: 'Morgen kommt der Weihnachtsmann', by: 'Volkslied (Twinkle Twinkle Little Star)', bpm: 100, level: 1,
      mel: 'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2',
      chords: 'C C F C C G C G C C F C', tags: 'weihnachten kinderlied twinkle little star anfaenger' },
    { id: 'mary', cat: 'Kinderlieder & Feste', title: 'Mary Had a Little Lamb', by: 'Volkslied', bpm: 110, level: 1,
      mel: 'E4 D4 C4 D4 | E4 E4 E4:2 | D4 D4 D4:2 | E4 G4 G4:2 | E4 D4 C4 D4 | E4 E4 E4 E4 | D4 D4 E4 D4 | C4:4',
      chords: 'C C G C C C G C', tags: 'kinderlied anfaenger englisch' },
    { id: 'london', cat: 'Kinderlieder & Feste', title: 'London Bridge Is Falling Down', by: 'Volkslied', bpm: 110, level: 1,
      mel: 'G4:1.5 A4:.5 G4 F4 | E4 F4 G4:2 | D4 E4 F4:2 | E4 F4 G4:2 | G4:1.5 A4:.5 G4 F4 | E4 F4 G4:2 | D4:2 G4:2 | E4 C4:3',
      chords: 'C C G C C C G C', tags: 'kinderlied englisch' },
    { id: 'freude', cat: 'Klassik', title: 'Ode an die Freude', by: 'Ludwig van Beethoven', bpm: 110, level: 1,
      mel: 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:.5 D4:2 | E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:.5 C4:2 | D4 D4 E4 C4 | D4 E4:.5 F4:.5 E4 C4 | D4 E4:.5 F4:.5 E4 D4 | C4 D4 G3:2 | E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:.5 C4:2',
      chords: 'C G C G C G C C G C G G C G C C', tags: 'klassik freude schoener goetterfunken europahymne 9. sinfonie' },
    { id: 'jingle', cat: 'Weihnachten', title: 'Jingle Bells (Refrain)', by: 'James Lord Pierpont', bpm: 120, level: 1,
      mel: 'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | E4 D4 D4 E4 | D4:2 G4:2 | E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4 F4 | F4 E4 E4 E4:.5 E4:.5 | G4 G4 F4 D4 | C4:4',
      chords: 'C C C C F C G G C C C C F C G C', tags: 'weihnachten winter' },
    { id: 'saints', cat: 'Gospel & Spirituals', title: 'When the Saints Go Marching In', by: 'Traditional (Gospel)', bpm: 120, level: 1,
      mel: 'r C4 E4 F4 | G4:4 | r C4 E4 F4 | G4:4 | r C4 E4 F4 | G4:2 E4:2 | C4:2 E4:2 | D4:4 | r E4 E4 D4 | C4:3 C4 | E4:2 G4 G4 | F4:4 | r r E4 F4 | G4:2 E4:2 | C4:2 D4:2 | C4:4',
      chords: 'C C C C C C C G C C C7 F C C G C', tags: 'gospel jazz dixieland' },
    { id: 'macdonald', cat: 'Kinderlieder & Feste', title: 'Old MacDonald Had a Farm', by: 'Volkslied', bpm: 120, level: 1,
      mel: 'G4 G4 G4 D4 | E4 E4 D4:2 | B4 B4 A4 A4 | G4:3 D4 | G4 G4 G4 D4 | E4 E4 D4:2 | B4 B4 A4 A4 | G4:3 D4:.5 D4:.5 | G4 G4 G4 D4:.5 D4:.5 | G4 G4 G4:2 | G4:.5 G4:.5 G4 G4:.5 G4:.5 G4 | G4:.5 G4:.5 G4:.5 G4:.5 G4 G4 | G4 G4 G4 D4 | E4 E4 D4:2 | B4 B4 A4 A4 | G4:4',
      chords: 'G C D G G C D G G G G G G C D G', tags: 'kinderlied englisch bauernhof' },
    { id: 'susanna', cat: 'Volkslieder & Folk', title: 'Oh! Susanna', by: 'Stephen Foster', bpm: 120, level: 2,
      mel: 'r:3 C4:.5 D4:.5 | E4 G4 G4:1.5 A4:.5 | G4 E4 C4:1.5 D4:.5 | E4 E4 D4 C4 | D4:3 C4:.5 D4:.5 | E4 G4 G4:1.5 A4:.5 | G4 E4 C4:1.5 D4:.5 | E4 E4 D4 D4 | C4:4',
      chords: 'C C C C G C C G C', tags: 'country folk banjo' },
    { id: 'sailor', cat: 'Volkslieder & Folk', title: 'Drunken Sailor', by: 'Seemannslied', bpm: 120, level: 2,
      mel: 'A4 A4:.5 A4:.5 A4 A4:.5 A4:.5 | A4 D4 F4 A4 | G4 G4:.5 G4:.5 G4 G4:.5 G4:.5 | G4 C4 E4 G4 | A4 A4:.5 A4:.5 A4 A4:.5 A4:.5 | A4 B4 C5 D5 | C5 A4 G4 E4 | D4:2 D4:2 | A4:2 A4:2 | A4 D4 F4 A4 | G4:2 G4:2 | G4 C4 E4 G4 | A4:2 A4:2 | A4 B4 C5 D5 | C5 A4 G4 E4 | D4:2 D4:2',
      chords: 'Dm Dm C C Dm Dm C Dm Dm Dm C C Dm Dm C Dm', tags: 'shanty seemann piraten folk' },
    { id: 'nachtmusik', cat: 'Klassik', title: 'Eine kleine Nachtmusik', by: 'Wolfgang Amadeus Mozart', bpm: 120, level: 2,
      mel: 'G4 r:.5 D4:.5 G4 r:.5 D4:.5 | G4:.5 D4:.5 G4:.5 B4:.5 D5:2 | C5 r:.5 A4:.5 C5 r:.5 A4:.5 | C5:.5 A4:.5 F#4:.5 A4:.5 D4:2 | G4 r:.5 D4:.5 G4 r:.5 D4:.5 | G4:.5 D4:.5 G4:.5 B4:.5 D5:2 | C5 r:.5 A4:.5 C5 r:.5 A4:.5 | C5:.5 A4:.5 F#4:.5 A4:.5 D4:2',
      chords: 'G G D7 D7 G G D7 D7', tags: 'klassik mozart serenade' },
    { id: 'schicksal', cat: 'Klassik', title: '5. Sinfonie (Anfang)', by: 'Ludwig van Beethoven', bpm: 108, level: 2,
      mel: 'r:.5 G4:.5 G4:.5 G4:.5 Eb4:2 | r:.5 F4:.5 F4:.5 F4:.5 D4:2 | r:.5 G4:.5 G4:.5 G4:.5 Eb4:.5 Ab4:.5 Ab4:.5 Ab4:.5 | G4:.5 Eb5:.5 Eb5:.5 Eb5:.5 C5:2',
      chords: 'Cm G Cm Cm', tags: 'klassik schicksalssinfonie beethoven 5' },
    { id: 'bergkoenig', cat: 'Klassik', title: 'In der Halle des Bergkönigs', by: 'Edvard Grieg', bpm: 120, level: 2,
      mel: 'B3 C#4 D4 E4 | F#4 D4 F#4:2 | F4 C#4 F4:2 | E4 C4 E4:2 | B3 C#4 D4 E4 | F#4 D4 F#4 B4 | A4 F#4 D4 F#4 | A4:4 | B3 C#4 D4 E4 | F#4 D4 F#4:2 | F4 C#4 F4:2 | E4 C4 E4:2 | B3 C#4 D4 E4 | F#4 D4 F#4 B4 | A4 F#4 D4 F#4 | A4:4',
      chords: 'Bm Bm C# C Bm Bm D D Bm Bm C# C Bm Bm D D', tags: 'klassik peer gynt grieg metal' },
    { id: 'kanon', cat: 'Klassik', title: 'Kanon in D', by: 'Johann Pachelbel', bpm: 100, level: 2,
      mel: 'F#4:4 | E4:4 | D4:4 | C#4:4 | B3:4 | A3:4 | B3:4 | C#4:4 | D4 F#4 A4 F#4 | C#4 E4 A4 E4 | B3 D4 F#4 D4 | A3 C#4 F#4 C#4 | B3 D4 G4 D4 | A3 D4 F#4 D4 | B3 D4 G4 D4 | C#4 E4 A4 E4',
      chords: 'D A Bm F#m G D G A D A Bm F#m G D G A', tags: 'klassik hochzeit canon pachelbel' },

    // ---- 3/4-Takt ----
    { id: 'birthday', title: 'Happy Birthday', by: 'Mildred & Patty Hill (gemeinfrei)', bpm: 110, level: 1, meter: 3, cat: 'Kinderlieder & Feste',
      mel: 'r:2 G3:.75 G3:.25 | A3 G3 C4 | B3:2 G3:.75 G3:.25 | A3 G3 D4 | C4:2 G3:.75 G3:.25 | G4 E4 C4 | B3 A3 F4:.75 F4:.25 | E4 C4 D4 | C4:3',
      chords: 'C C G G C C F G C', tags: 'geburtstag party zum geburtstag viel glueck' },
    { id: 'rowboat', title: 'Row, Row, Row Your Boat', by: 'Volkslied', bpm: 90, level: 1, meter: 3, cat: 'Kinderlieder & Feste',
      mel: 'C4:1.5 C4:1.5 | C4 D4:.5 E4:1.5 | E4 D4:.5 E4 F4:.5 | G4:3 | C5:.5 C5:.5 C5:.5 G4:.5 G4:.5 G4:.5 | E4:.5 E4:.5 E4:.5 C4:.5 C4:.5 C4:.5 | G4 F4:.5 E4 D4:.5 | C4:3',
      chords: 'C C C C C C G C', tags: 'kanon kinderlied englisch boot' },
    { id: 'yankee', title: 'Yankee Doodle', by: 'Volkslied', bpm: 110, level: 1, cat: 'Volkslieder & Folk',
      mel: 'C4:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4:.5 D4:.5 G3:.5 | C4:.5 C4:.5 D4:.5 E4:.5 C4 B3 | C4:.5 C4:.5 D4:.5 E4:.5 F4:.5 E4:.5 D4:.5 C4:.5 | B3:.5 G3:.5 A3:.5 B3:.5 C4 C4',
      chords: 'C G F C', tags: 'amerika marsch' },
    { id: 'joy', title: 'Joy to the World', by: 'G. F. Händel / L. Mason', bpm: 100, level: 2, cat: 'Weihnachten',
      mel: 'C5:2 B4:1.5 A4:.5 | G4:3 F4 | E4:2 D4:2 | C4:3 G4 | A4:3 A4 | B4:3 B4 | C5:3 C5 | C5 B4 A4 G4 | G4:1.5 F4:.5 E4 C5 | C5 B4 A4 G4 | G4:1.5 F4:.5 E4 E4 | E4 E4 E4 E4:.5 F4:.5 | G4:3 F4:.5 E4:.5 | D4 D4 D4 D4:.5 E4:.5 | F4:3 E4:.5 D4:.5 | C4 C5:2 A4 | G4:1.5 F4:.5 E4 F4 | E4:2 D4:2 | C4:4',
      chords: 'C C G C F G C C C C C C C G G C C G C', tags: 'weihnachten freue dich welt' },
    { id: 'stillenacht', title: 'Stille Nacht, heilige Nacht', by: 'Franz Xaver Gruber', bpm: 80, tr: -5, level: 2, meter: 3, cat: 'Weihnachten',
      mel: 'G4:1.5 A4:.5 G4 | E4:3 | G4:1.5 A4:.5 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 | D5:2 D5 | F5:1.5 D5:.5 B4 | C5:3 | E5:3 | C5:1.5 G4:.5 E4 | G4:1.5 F4:.5 D4 | C4:3 | C4:3',
      chords: 'C C C C G G C C F F C C F F C C G G C C C G C C', tags: 'weihnachten silent night heiligabend' },
    { id: 'amazing', title: 'Amazing Grace', by: 'Traditional (Gospel)', bpm: 90, level: 2, meter: 3, cat: 'Gospel & Spirituals',
      mel: 'r:2 D4 | G4:2 B4:.5 G4:.5 | B4:2 A4 | G4:2 E4 | D4:2 D4 | G4:2 B4:.5 G4:.5 | B4:2 A4 | D5:3 | D5:2 B4 | D5:2 B4:.5 G4:.5 | B4:2 A4 | G4:2 E4 | D4:2 D4 | G4:2 B4:.5 G4:.5 | B4:2 A4 | G4:3',
      chords: 'G G G C G G G D D G G C G G D G', tags: 'gospel kirche hymne' },
    { id: 'greensleeves', title: 'Greensleeves', by: 'Traditional (England)', bpm: 100, level: 2, meter: 3, cat: 'Volkslieder & Folk',
      mel: 'r:2 A4 | C5:2 D5 | E5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4 | C5:2 A4 | A4:1.5 G#4:.5 A4 | B4:2 G#4 | E4:2 A4 | C5:2 D5 | E5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4 | C5:1.5 B4:.5 A4 | G#4:1.5 F#4:.5 G#4 | A4:3 | A4:3',
      chords: 'Am Am C G Em Am E E Am Am C G Em Am E Am Am', tags: 'mittelalter folk england' },
    { id: 'menuett', title: 'Menuett in G', by: 'Christian Petzold (Notenbüchlein Bach)', bpm: 120, level: 2, meter: 3, cat: 'Klassik',
      mel: 'D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5 | F#4 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3 | D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5 | A4 B4:.5 A4:.5 G4:.5 F#4:.5 | G4:3',
      chords: 'G G C G C G D D G G C G C G D G', tags: 'klassik bach menuett' },
    { id: 'elise', title: 'Für Elise (Anfang)', by: 'Ludwig van Beethoven', bpm: 70, level: 3, meter: 3, cat: 'Klassik',
      mel: 'r:2.5 E5:.25 D#5:.25 | E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 G#4:.25 B4:.25 C5:.5 r:.25 E4:.25 E5:.25 D#5:.25 | E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 C5:.25 B4:.25 A4:1.5',
      chords: 'Am Am E Am E', tags: 'klassik klavier beethoven elise' },

    { id: 'wewish', title: 'We Wish You a Merry Christmas', by: 'Traditional (England)', bpm: 120, level: 1, meter: 3, cat: 'Weihnachten',
      mel: 'r:2 D4 | G4 G4:.5 A4:.5 G4:.5 F#4:.5 | E4 E4 E4 | A4 A4:.5 B4:.5 A4:.5 G4:.5 | F#4 D4 D4 | B4 B4:.5 C5:.5 B4:.5 A4:.5 | G4 E4 D4:.5 D4:.5 | E4 A4 F#4 | G4:3',
      chords: 'G G C D D Em C D G', tags: 'weihnachten christmas frohe' },
    { id: 'wenceslas', title: 'Good King Wenceslas', by: 'Traditional (Piae Cantiones)', bpm: 110, level: 1, cat: 'Weihnachten',
      mel: 'G4 G4 G4 A4 | G4 G4 D4:2 | E4 D4 E4 F#4 | G4:2 G4:2 | G4 G4 G4 A4 | G4 G4 D4:2 | E4 D4 E4 F#4 | G4:2 G4:2 | D5 C5 B4 A4 | B4 A4 G4:2 | E4 D4 E4 F#4 | G4:2 G4:2 | D4 D4 E4 F#4 | G4 G4 A4:2 | D5 C5 B4 A4 | G4:2 C5:2 | G4:4',
      chords: 'G G C G G G C G G G D G G D G C G', tags: 'weihnachten koenig' },
    { id: 'deckhalls', title: 'Deck the Halls (Anfang)', by: 'Traditional (Wales)', bpm: 120, level: 1, cat: 'Weihnachten',
      mel: 'G4:1.5 F4:.5 E4 D4 | C4 D4 E4 C4 | D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 | C4 B3 C4:2 | G4:1.5 F4:.5 E4 D4 | C4 D4 E4 C4 | D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 | C4 B3 C4:2',
      chords: 'C C G C C C G C', tags: 'weihnachten fa la la' },
    { id: 'korobeiniki', title: 'Korobeiniki', by: 'Volkslied (Russland)', bpm: 140, level: 2, cat: 'Volkslieder & Folk',
      mel: 'E5 B4:.5 C5:.5 D5 C5:.5 B4:.5 | A4 A4:.5 C5:.5 E5 D5:.5 C5:.5 | B4:1.5 C5:.5 D5 E5 | C5 A4 A4:2 | r:.5 D5 F5:.5 A5 G5:.5 F5:.5 | E5:1.5 C5:.5 E5 D5:.5 C5:.5 | B4 B4:.5 C5:.5 D5 E5 | C5 A4 A4:2',
      chords: 'E Am E Am Dm C E Am', tags: 'russland russisch volkslied spiel' },
    { id: 'godsave', title: 'God Save the King (My Country, ’Tis of Thee)', by: 'Traditional', bpm: 90, level: 1, meter: 3, cat: 'Volkslieder & Folk',
      mel: 'G4 G4 A4 | F#4:1.5 G4:.5 A4 | B4 B4 C5 | B4:1.5 A4:.5 G4 | A4 G4 F#4 | G4:3 | D5 D5 D5 | D5:1.5 C5:.5 B4 | C5 C5 C5 | C5:1.5 B4:.5 A4 | B4 C5:.5 B4:.5 A4:.5 G4:.5 | B4:1.5 C5:.5 D5 | E5:.5 C5:.5 B4 A4 | G4:3',
      chords: 'G D G G D G G G C D G G C G', tags: 'hymne england amerika heil dir im siegerkranz' },
    // ---- weitere Übungen ----
    { id: 'spider', title: 'Finger-Übung „Spinne“ (1-2-3-4)', by: 'Übung', bpm: 80, level: 1, practice: true, gen: 'spider', cat: 'Übungen',
      chords: 'E5 E5 E5 E5 E5 E5', tags: 'uebung finger aufwaermen chromatisch spinne' },
    { id: 'gdur', title: 'G-Dur-Tonleiter', by: 'Übung', bpm: 80, level: 1, practice: true, cat: 'Übungen',
      mel: 'G2@0 A2@1 B2@1 C3@1 | D3@2 E3@2 F#3@2 G3@3 | G3@3 F#3@2 E3@2 D3@2 | C3@1 B2@1 A2@1 G2@0',
      chords: 'G G D G', tags: 'uebung tonleiter anfaenger' },
    { id: 'pentaem', title: 'Pentatonik-Übung in Em (offen)', by: 'Übung', bpm: 90, level: 1, practice: true, cat: 'Übungen',
      mel: 'E2@0 G2@0 A2@1 B2@1 | D3@2 E3@2 G3@3 A3@3 | B3@4 D4@4 E4@5 G4@5 | G4@5 E4@5 D4@4 B3@4 | A3@3 G3@3 E3@2 D3@2 | B2@1 A2@1 G2@0 E2@0',
      chords: 'Em Em Em Em Em Em', tags: 'uebung pentatonik solo rock blues' },
    { id: 'bluesa', title: '12-Takt-Blues in A (Akkorde)', by: 'Übung', bpm: 100, level: 2, practice: true, gen: 'strum', swing: 0.6, cat: 'Übungen',
      chords: 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7', tags: 'uebung blues akkorde shuffle' },
    { id: 'reggae', title: 'Reggae-Offbeat Am – Dm – Em', by: 'Übung', bpm: 80, level: 2, practice: true, gen: 'offbeat', cat: 'Übungen',
      chords: 'Am Am Dm Dm Am Am Em Am', tags: 'uebung reggae offbeat rhythmus' },
    { id: 'picking', title: 'Zupf-Muster C – Am – F – G', by: 'Übung', bpm: 80, level: 2, practice: true, gen: 'arp', cat: 'Übungen',
      chords: 'C Am F G C Am F G', tags: 'uebung zupfen picking fingerstyle' },
    { id: 'rockE', title: 'Rock-Akkorde E – A – D', by: 'Übung', bpm: 120, level: 1, practice: true, gen: 'strum', rock: true, cat: 'Übungen',
      chords: 'E E A A D D A E', tags: 'uebung rock akkorde schrummeln' },
    { id: 'minor', title: 'Moll-Akkorde Em – Am – Dm', by: 'Übung', bpm: 90, level: 1, practice: true, gen: 'strum', cat: 'Übungen',
      chords: 'Em Em Am Am Dm Dm Em Em', tags: 'uebung akkorde moll traurig' },
    // ---- Übungen ----
    { id: 'rising', title: 'Picking-Übung in Am (Arpeggio)', by: 'Übung', bpm: 90, level: 2, meter: 3, practice: true, gen: 'arp', cat: 'Übungen',
      chords: 'Am C D F Am C E E Am C D F Am E Am Am', tags: 'uebung zupfen picking arpeggio fingerstyle moll' },
    { id: 'campfire', title: 'Lagerfeuer-Akkorde G – C – D', by: 'Übung', bpm: 90, level: 1, practice: true, gen: 'strum', cat: 'Übungen',
      chords: 'G G C C D D G G G C G D G C D G', tags: 'uebung akkorde anfaenger lagerfeuer schrummeln' },
    { id: 'pop4', title: 'Pop-Akkorde Am – F – C – G', by: 'Übung', bpm: 100, level: 1, practice: true, gen: 'strum', cat: 'Übungen',
      chords: 'Am F C G Am F C G C G Am F C G Am Am', tags: 'uebung akkorde pop vier akkorde' },
    { id: 'walzer', title: 'Walzer-Begleitung C – G – F', by: 'Übung', bpm: 110, level: 1, meter: 3, practice: true, gen: 'waltz', cat: 'Übungen',
      chords: 'C C G G C C F F C C G G F G C C', tags: 'uebung walzer drei viertel akkorde' },
    // ---- Übungen (eigene) ----
    { id: 'blues', cat: 'Übungen', title: '12-Takt-Blues in E (Shuffle)', by: 'Übung', bpm: 100, level: 2, swing: 0.6, practice: true,
      gen: 'blues', chords: 'E E E E A A E E B A E B', tags: 'uebung blues shuffle boogie riff' },
    { id: 'power', cat: 'Übungen', title: 'Rock-Riff mit Power-Chords', by: 'Übung', bpm: 110, level: 2, practice: true, rock: true,
      mel: 'E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 G2@0+D3@1:.5 G2@0+D3@1:.5 A2@1+E3@2:.5 A2@1+E3@2:.5 | E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 A2@1+E3@2 G2@0+D3@1 | E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 G2@0+D3@1:.5 G2@0+D3@1:.5 A2@1+E3@2:.5 A2@1+E3@2:.5 | E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 E2@0+B2@1:.5 D3@2+A3@3:2',
      chords: 'E5 E5 E5 E5', tags: 'uebung rock riff powerchord metal' },
    { id: 'penta', cat: 'Übungen', title: 'Pentatonik-Übung in Am', by: 'Übung', bpm: 90, level: 2, practice: true,
      mel: 'A2@0 C3@0 D3@1 E3@1 | G3@2 A3@2 C4@3 D4@3 | E4@4 G4@4 A4@5 C5@5 | C5@5 A4@5 G4@4 E4@4 | D4@3 C4@3 A3@2 G3@2 | E3@1 D3@1 C3@0 A2@0',
      chords: 'Am Am Am Am Am Am', tags: 'uebung tonleiter pentatonik solo lead' },
    { id: 'cdur', cat: 'Übungen', title: 'C-Dur-Tonleiter', by: 'Übung', bpm: 80, level: 1, practice: true,
      mel: 'C3@1 D3@2 E3@2 F3@2 | G3@3 A3@3 B3@4 C4@4 | C4@4 B3@4 A3@3 G3@3 | F3@2 E3@2 D3@2 C3@1',
      chords: 'C C G C', tags: 'uebung tonleiter anfaenger' }
  ];

  const LET = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
  function pitch(t) {
    const m = /^([A-H])(#|b)?(-?\d)$/.exec(t);
    if (!m) throw new Error('Ton? ' + t);
    return 12 * (+m[3] + 1) + LET[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  S.parseChord = function (t) {
    const m = /^([A-H])(#|b)?(m|5|7)?$/.exec(t);
    if (!m) return null;
    return { root: (LET[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12, suffix: m[3] || '' };
  };

  function genBlues(song) {
    const roots = { E: 40, A: 45, B: 47 };
    const out = [];
    song.chords.split(/\s+/).forEach((c, bar) => {
      const r = roots[c];
      [0, 0, 7, 7, 9, 9, 7, 7].forEach((iv, i) => out.push({ midi: r + iv, start: bar * 4 + i * 0.5, dur: 0.45, string: c === 'E' ? (iv ? 1 : 0) : c === 'A' ? (iv ? 2 : 1) : (iv ? 2 : 1) }));
    });
    return out;
  }

  // Akkord-Übungen aus den Griffbildern: Zupfen (arp), Schrummeln (strum), Walzer (waltz)
  function genChords(song) {
    const out = [], bpb = song.meter || 4, T = [40, 45, 50, 55, 59, 64];
    S.chordsOf(song).forEach((c, bar) => {
      const sh = S.shape(c); if (!sh) return;
      const strs = sh.map((f, i) => (f >= 0 ? { midi: T[i] + f, string: i } : null)).filter(Boolean);
      const b0 = bar * bpb, bass = strs[0], top = strs.filter((x) => x.string >= 3);
      const add = (x, start, dur) => out.push({ midi: x.midi, start, dur: dur * 0.95, vel: 0.8, string: x.string });
      if (song.gen === 'spider') {
        const sIdx = bar % 6;
        [1, 2, 3, 4].forEach((f, k) => out.push({ midi: T[sIdx] + f, start: b0 + k, dur: 0.9, vel: 0.8, string: sIdx }));
        return;
      }
      if (song.gen === 'offbeat') { [0.5, 1.5, 2.5, 3.5].forEach((q) => top.forEach((x) => add(x, b0 + q, 0.35))); add(bass, b0, 0.5); return; }
      if (song.gen === 'arp') {
        [bass, top[0], top[1], top[2], top[1], top[0]].forEach((x, k) => x && add(x, b0 + k * 0.5, 0.5));
      } else if (song.gen === 'waltz') {
        add(bass, b0, 1); [1, 2].forEach((q) => top.forEach((x) => add(x, b0 + q, 0.8)));
      } else {
        [0, 1, 2, 3].forEach((q) => strs.forEach((x) => add(x, b0 + q, 0.9)));
      }
    });
    return out;
  }

  // Melodie-Text -> Noten {midi,start,dur,vel,string}
  S.parseMelody = function (song) {
    if (song.gen === 'blues') return genBlues(song);
    if (['arp', 'strum', 'waltz', 'spider', 'offbeat'].includes(song.gen)) return genChords(song);
    const notes = [];
    let beat = 0;
    song.mel.split('|').forEach((barTxt, bi) => {
      const b0 = beat;
      barTxt.trim().split(/\s+/).filter(Boolean).forEach((tok) => {
        let [body, dur] = tok.split(':');
        dur = dur ? parseFloat(dur) : 1;
        if (body !== 'r') {
          body.split('+').forEach((p) => {
            const [pt, str] = p.split('@');
            notes.push({ midi: pitch(pt), start: beat, dur: dur * 0.95, vel: 0.85, string: str != null ? +str : null });
          });
        }
        beat += dur;
      });
      if (Math.abs(beat - b0 - (song.meter || 4)) > 1e-6) throw new Error(song.id + ': Takt ' + (bi + 1) + ' hat ' + (beat - b0) + ' Schläge');
    });
    return notes;
  };
  S.chordsOf = (song) => song.chords.split(/\s+/).filter(Boolean).map(S.parseChord);
  S.bars = (song) => S.chordsOf(song).length;

  // ---------- Griffbilder ----------
  // Saiten von tiefer E bis hoher e, -1 = nicht spielen, 0 = leer
  const SHAPES = {
    'C': [-1, 3, 2, 0, 1, 0], 'D': [-1, -1, 0, 2, 3, 2], 'E': [0, 2, 2, 1, 0, 0], 'F': [-1, -1, 3, 2, 1, 1],
    'G': [3, 2, 0, 0, 0, 3], 'A': [-1, 0, 2, 2, 2, 0], 'H': [-1, 2, 4, 4, 4, 2],
    'Cm': [-1, 3, 5, 5, 4, 3], 'Dm': [-1, -1, 0, 2, 3, 1], 'Em': [0, 2, 2, 0, 0, 0], 'Fm': [1, 3, 3, 1, 1, 1],
    'Gm': [3, 5, 5, 3, 3, 3], 'Am': [-1, 0, 2, 2, 1, 0], 'Hm': [-1, 2, 4, 4, 3, 2], 'F#m': [2, 4, 4, 2, 2, 2],
    'C#m': [-1, 4, 6, 6, 5, 4], 'C#': [-1, 4, 6, 6, 6, 4], 'F#': [2, 4, 4, 3, 2, 2], 'D#': [-1, 6, 8, 8, 8, 6], 'G#': [4, 6, 6, 5, 4, 4], 'A#': [-1, 1, 3, 3, 3, 1],
    'C7': [-1, 3, 2, 3, 1, 0], 'D7': [-1, -1, 0, 2, 1, 2], 'E7': [0, 2, 0, 1, 0, 0], 'G7': [3, 2, 0, 0, 0, 1], 'A7': [-1, 0, 2, 0, 2, 0], 'H7': [-1, 2, 1, 2, 0, 2]
  };
  const EASY = { 'C': 1, 'D': 1, 'E': 1, 'G': 1, 'A': 1, 'Am': 1, 'Em': 1, 'Dm': 1, 'E7': 1, 'A7': 1, 'D7': 1.2, 'G7': 1.2, 'C7': 1.5, 'H7': 2, 'F': 2 };
  S.CATS = ['Kinderlieder & Feste', 'Weihnachten', 'Volkslieder & Folk', 'Gospel & Spirituals', 'Klassik', 'Übungen'];
  S.chordLabel = (c) => Analysis.chordName(c);
  S.shape = function (c) {
    const name = Analysis.chordName(c);
    if (c.suffix === '5') { // Power-Chord: Grundton auf E- oder A-Saite
      const fe = (c.root - 4 + 12) % 12, fa = (c.root - 9 + 12) % 12;
      return fe <= fa ? [fe, fe + 2, fe + 2, -1, -1, -1] : [-1, fa, fa + 2, fa + 2, -1, -1];
    }
    return SHAPES[name] || null;
  };
  S.difficulty = function (c) {
    if (!c) return 0;
    if (c.suffix === '5') return 1;
    const n = Analysis.chordName(c);
    return EASY[n] || (SHAPES[n] ? 3 : 5);
  };
  S.transposeChord = (c, k) => (c ? { root: (c.root + k + 120) % 12, suffix: c.suffix } : c);

  function uniqChords(chords) { const m = {}; chords.forEach((c) => { if (c) m[c.root + c.suffix] = c; }); return Object.values(m); }
  // Kapodaster: Griffe, die mit Kapo im Bund k gespielt werden
  S.bestCapo = function (chords) {
    let best = { capo: 0, cost: Infinity };
    const uniq = uniqChords(chords);
    for (let k = 0; k <= 7; k++) {
      const cost = uniq.reduce((a, c) => a + S.difficulty(S.transposeChord(c, -k)), 0) + k * 0.5;
      if (cost < best.cost) best = { capo: k, cost };
    }
    best.shapes = chords.map((c) => S.transposeChord(c, -best.capo));
    return best;
  };
  // Leichteste Tonart: ganzen Song um k Halbtöne verschieben (Akkorde + Melodie im 1. Lagebereich)
  S.easiestShift = function (chords, notes) {
    let best = { k: 0, cost: Infinity };
    const uniq = uniqChords(chords);
    for (let k = -6; k <= 6; k++) {
      let cost = uniq.reduce((a, c) => a + S.difficulty(S.transposeChord(c, k)), 0);
      notes.forEach((n) => {
        const m = n.midi + k;
        if (m < 40 || m > 79) cost += 3;
        else {
          const ps = Analysis.positions(m);
          const f = Math.min.apply(null, ps.map((p) => p.fret));
          cost += f > 4 ? 0.3 / notes.length * 8 : 0;
        }
      });
      cost += Math.abs(k) * 0.5;
      if (cost < best.cost) best = { k, cost };
    }
    return best.k;
  };

  // Griffbild als SVG
  S.chordSvg = function (c, big) {
    const sh = S.shape(c); const name = Analysis.chordName(c);
    const W = big ? 150 : 86, H = big ? 180 : 104, x0 = W * 0.18, x1 = W * 0.88, y0 = H * 0.24, fretH = (H * 0.68) / 5;
    if (!sh) return `<svg class="chord-svg" width="${W}" height="${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" font-size="${big ? 28 : 18}">${name}</text></svg>`;
    const used = sh.filter((f) => f > 0);
    const minF = used.length ? Math.min.apply(null, used) : 1, maxF = used.length ? Math.max.apply(null, used) : 1;
    const base = maxF > 5 || (minF > 2 && maxF > 4) ? minF : 1;
    const dx = (x1 - x0) / 5;
    let s = `<svg class="chord-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><text x="${W / 2}" y="${H * 0.11}" text-anchor="middle" font-weight="700" font-size="${big ? 22 : 14}" fill="currentColor">${name}</text>`;
    if (base === 1) s += `<rect x="${x0}" y="${y0 - 3}" width="${x1 - x0}" height="4" fill="currentColor"/>`;
    else s += `<text x="${x0 - 4}" y="${y0 + fretH * 0.65}" text-anchor="end" font-size="${big ? 13 : 9}" fill="currentColor">${base}</text>`;
    for (let i = 0; i <= 5; i++) s += `<line x1="${x0}" x2="${x1}" y1="${y0 + i * fretH}" y2="${y0 + i * fretH}" stroke="currentColor" stroke-opacity=".5"/>`;
    for (let i = 0; i < 6; i++) s += `<line y1="${y0}" y2="${y0 + 5 * fretH}" x1="${x0 + i * dx}" x2="${x0 + i * dx}" stroke="currentColor" stroke-opacity=".8"/>`;
    sh.forEach((f, i) => {
      const x = x0 + i * dx;
      if (f < 0) s += `<text x="${x}" y="${y0 - 7}" text-anchor="middle" font-size="${big ? 13 : 9}" fill="currentColor">✕</text>`;
      else if (f === 0) s += `<circle cx="${x}" cy="${y0 - 10}" r="${big ? 5 : 3.5}" fill="none" stroke="currentColor"/>`;
      else s += `<circle cx="${x}" cy="${y0 + (f - base + 0.5) * fretH}" r="${big ? 8 : 5}" class="dot"/>`;
    });
    return s + '</svg>';
  };

  S.STRUM = ['↓', '↓', '↑', '↑', '↓', '↑'];
  S.youtubeUrl = (title) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(title + ' Gitarre lernen einfach');
  S.songsterrUrl = (q) => 'https://www.songsterr.com/?pattern=' + encodeURIComponent(q);
  S.ugUrl = (q) => 'https://www.ultimate-guitar.com/search.php?search_type=title&value=' + encodeURIComponent(q);

  window.Songbook = S;
})();
