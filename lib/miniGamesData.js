// Données des nouveaux mini-jeux familiaux (multi-générations : enfants, parents, grands-parents)

const MOST_LIKELY_QUESTIONS = [
  'Qui est le plus susceptible de s’endormir devant un film de Noël ?',
  'Qui est le plus susceptible de secouer ses cadeaux avant minuit ?',
  'Qui est le plus susceptible de reprendre trois fois de la bûche ?',
  'Qui est le plus susceptible d’oublier d’enlever l’étiquette de prix d’un cadeau ?',
  'Qui est le plus susceptible de pleurer devant un film émouvant ?',
  'Qui est le plus susceptible de chanter le plus fort pendant « Petit Papa Noël » ?',
  'Qui est le plus susceptible de tricher gentiment aux jeux de société ?',
  'Qui est le plus susceptible d’arriver en dernier à table ?',
  'Qui est le plus susceptible de perdre ses clés ou son téléphone ?',
  'Qui est le plus susceptible de faire la meilleure blague du réveillon ?',
  'Qui est le plus susceptible de finir les chocolats en cachette ?',
  'Qui est le plus susceptible de raconter une vieille anecdote déjà entendue dix fois ?',
  'Qui est le plus susceptible d’offrir un cadeau fait maison ?',
  'Qui est le plus susceptible de garder son pull de Noël toute la semaine ?',
  'Qui est le plus susceptible de faire tomber le sapin ou une boule ?',
  'Qui est le plus susceptible de se lever en premier le 25 décembre ?',
  'Qui est le plus susceptible de lancer une bataille de boules de neige ?',
  'Qui est le plus susceptible d’être le meilleur cuisinier de la table ?',
  'Qui est le plus susceptible d’emballer un cadeau de façon très originale ?',
  'Qui est le plus susceptible de vouloir déjà préparer le Noël prochain ?',
];

const TRUE_FALSE_QUESTIONS = [
  {
    statement: 'Les flocons de neige sont toujours blancs lorsqu’on les regarde de très près.',
    isTrue: false,
    explanation: 'En réalité, les cristaux de glace sont transparents ! Ils paraissent blancs car ils reflètent toute la lumière.',
  },
  {
    statement: '« Petit Papa Noël » de Tino Rossi est le single le plus vendu de l’histoire en France.',
    isTrue: true,
    explanation: 'Enregistré en 1946, il dépasse les 5 millions d’exemplaires vendus en France !',
  },
  {
    statement: 'Le mot « Noël » vient du latin « natalis », qui signifie « naissance ».',
    isTrue: true,
    explanation: 'Eh oui, tout simplement !',
  },
  {
    statement: 'En Australie, on fête Noël en plein milieu de l’été.',
    isTrue: true,
    explanation: 'Dans l’hémisphère sud, décembre est un mois d’été — beaucoup font un barbecue sur la plage !',
  },
  {
    statement: 'Les rennes femelles perdent leurs bois avant l’hiver, mais les mâles les gardent jusqu’au printemps.',
    isTrue: false,
    explanation: 'C’est l’inverse ! Les mâles les perdent en automne : tous les rennes du Père Noël seraient donc des femelles (ou des mâles castrés).',
  },
  {
    statement: 'Au Japon, il est très courant de manger du poulet frit (KFC) le soir de Noël.',
    isTrue: true,
    explanation: 'Une campagne publicitaire de 1974 en a fait une immense tradition familiale !',
  },
  {
    statement: 'Il existe une vraie ville appelée « Saint-Nicolas » en France, mais pas de ville appelée « Noël ».',
    isTrue: false,
    explanation: 'Il existe bien des communes françaises portant le nom de Noël, comme Noël-Cerneux dans le Doubs !',
  },
  {
    statement: 'Le gui est une plante qui pousse toute seule dans la terre comme un buisson.',
    isTrue: false,
    explanation: 'C’est une plante semi-parasite qui pousse accrochée aux branches des arbres.',
  },
  {
    statement: 'Un vrai sapin de Noël met en moyenne entre 7 et 10 ans pour atteindre 2 mètres de haut.',
    isTrue: true,
    explanation: 'Il faut beaucoup de patience avant qu’il arrive dans le salon !',
  },
  {
    statement: 'Le père Noël porte un manteau rouge uniquement à cause d’une pub de soda.',
    isTrue: false,
    explanation: 'Le rouge existait déjà sur des illustrations du XIXe siècle (comme celles de Thomas Nast) — la pub l’a surtout rendu mondialement célèbre.',
  },
  {
    statement: 'Le premier calendrier de l’Avent en carton avec des fenêtres vient d’Allemagne.',
    isTrue: true,
    explanation: 'Imaginé à Munich au début du XXe siècle pour faire patienter les enfants.',
  },
  {
    statement: 'Les pingouins et les ours polaires vivent tous les deux au Pôle Nord.',
    isTrue: false,
    explanation: 'Les ours polaires vivent au Pôle Nord (Arctique), les manchots vivent dans l’hémisphère sud (Antarctique).',
  },
  {
    statement: 'La bûche de Noël pâtissière a été inventée en France au XIXe siècle.',
    isTrue: true,
    explanation: 'Elle remplace symboliquement la vraie bûche de bois qu’on brûlait dans la cheminée.',
  },
  {
    statement: 'En Islande, la tradition parle non pas d’un Père Noël, mais de 13 lutins farceurs (les Jólasveinar).',
    isTrue: true,
    explanation: 'Chacun passe une nuit différente avant Noël avec son propre caractère rigolo !',
  },
  {
    statement: 'Un flocon de neige met environ 10 secondes à tomber d’un nuage jusqu’au sol.',
    isTrue: false,
    explanation: 'Il est si léger qu’il lui faut souvent près d’une heure pour atteindre le sol !',
  },
  {
    statement: 'Le pain d’épices existait déjà au Moyen Âge en Europe.',
    isTrue: true,
    explanation: 'Il était alors préparé avec du miel, de la farine de seigle et des épices précieuses.',
  },
  {
    statement: 'En Allemagne, certains cachent un cornichon en verre dans le sapin pour faire gagner un cadeau bonus.',
    isTrue: true,
    explanation: 'Le « Weihnachtsgurke » : le premier enfant qui le trouve ouvre son cadeau en premier !',
  },
  {
    statement: 'La chanson « Vive le vent » a été écrite directement en français.',
    isTrue: false,
    explanation: 'L’originale s’appelle « Jingle Bells » et a été écrite en anglais en 1857.',
  },
];

// Notes en Hz ou notations simples (ex: C4, D4, E4, F#4, G4, A4, B4, C5, R = silence)
// Format de chaque note : [note, duréeEnTemps]
const MELODIES = [
  {
    id: 'jingle_bells',
    title: 'Vive le vent (Jingle Bells)',
    tempo: 185,
    notes: [
      ['E5', 1], ['E5', 1], ['E5', 2],
      ['E5', 1], ['E5', 1], ['E5', 2],
      ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
      ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
    ],
  },
  {
    id: 'petit_papa_noel',
    title: 'Petit Papa Noël',
    tempo: 112,
    notes: [
      ['C4', 1], ['F4', 1], ['F4', 1], ['F4', 1], ['G4', 0.5], ['F4', 0.5], ['F4', 2],
      ['F4', 0.5], ['G4', 0.5], ['A4', 1], ['A4', 1], ['A4', 1], ['A#4', 0.5], ['A4', 0.5], ['G4', 2],
      ['C4', 0.5], ['C4', 0.5], ['F4', 1], ['F4', 1], ['F4', 1], ['G4', 0.5], ['F4', 0.5], ['E4', 2],
      ['F4', 0.5], ['G4', 0.5], ['A4', 1], ['A4', 1], ['G4', 1], ['F4', 2],
    ],
  },
  {
    id: 'mon_beau_sapin',
    title: 'Mon beau sapin',
    tempo: 116,
    notes: [
      ['C4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 2], ['G4', 1],
      ['A4', 1.5], ['A4', 0.5], ['A4', 2],
      ['R', 0.5], ['A4', 0.5], ['G4', 0.5], ['A4', 0.5], ['A#4', 1.5], ['E4', 1], ['G4', 1], ['F4', 2],
    ],
  },
  {
    id: 'douce_nuit',
    title: 'Douce nuit',
    tempo: 100,
    notes: [
      ['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3],
      ['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3],
      ['D5', 2], ['D5', 1], ['B4', 3],
      ['C5', 2], ['C5', 1], ['G4', 3],
    ],
  },
  {
    id: 'we_wish_you',
    title: 'We Wish You a Merry Christmas',
    tempo: 150,
    notes: [
      ['D4', 1], ['G4', 1], ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F#4', 0.5],
      ['E4', 1], ['E4', 1], ['E4', 1],
      ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5],
      ['F#4', 1], ['D4', 1], ['D4', 1],
      ['B4', 1], ['B4', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5],
      ['G4', 1], ['E4', 1], ['D4', 0.5], ['D4', 0.5],
      ['E4', 1], ['A4', 1], ['F#4', 1], ['G4', 2],
    ],
  },
  {
    id: 'frere_jacques',
    title: 'Frère Jacques',
    tempo: 132,
    notes: [
      ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
      ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
      ['E4', 1], ['F4', 1], ['G4', 2],
      ['E4', 1], ['F4', 1], ['G4', 2],
      ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1],
      ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1],
    ],
  },
  {
    id: 'au_clair_de_la_lune',
    title: 'Au clair de la lune',
    tempo: 118,
    notes: [
      ['C4', 1], ['C4', 1], ['C4', 1], ['D4', 1],
      ['E4', 2], ['D4', 2],
      ['C4', 1], ['E4', 1], ['D4', 1], ['D4', 1],
      ['C4', 3],
    ],
  },
  {
    id: 'joyeux_anniversaire',
    title: 'Joyeux Anniversaire',
    tempo: 132,
    notes: [
      ['G4', 0.75], ['G4', 0.25], ['A4', 1], ['G4', 1], ['C5', 1], ['B4', 2],
      ['G4', 0.75], ['G4', 0.25], ['A4', 1], ['G4', 1], ['D5', 1], ['C5', 2],
      ['G4', 0.75], ['G4', 0.25], ['G5', 1], ['E5', 1], ['C5', 1], ['B4', 1], ['A4', 1.5],
    ],
  },
  {
    id: 'ode_a_la_joie',
    title: 'L’Hymne à la joie (Beethoven)',
    tempo: 132,
    notes: [
      ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
      ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
      ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
      ['E4', 1.5], ['D4', 0.5], ['D4', 2],
    ],
  },
  {
    id: 'ah_vous_dirai_je',
    title: 'Ah ! vous dirai-je, maman (Brille petite étoile)',
    tempo: 120,
    notes: [
      ['C4', 1], ['C4', 1], ['G4', 1], ['G4', 1],
      ['A4', 1], ['A4', 1], ['G4', 2],
      ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1],
      ['D4', 1], ['D4', 1], ['C4', 2],
    ],
  },
];

// Questions Le Juste Prix : chaque question propose 6 valeurs (adultes)
// et une sélection de 4 valeurs plus simples (enfants) incluant la bonne réponse.
const JUSTE_PRIX_QUESTIONS = [
  {
    question: 'Combien de kilomètres séparent Paris du village du Père Noël (Rovaniemi) à vol d’oiseau ?',
    answer: '2 300 km',
    adultOptions: ['950 km', '1 450 km', '2 300 km', '3 100 km', '4 200 km', '5 800 km'],
    kidOptions: ['500 km', '2 300 km', '6 000 km', '12 000 km'],
    funFact: 'Environ 2 300 km — soit plus de 3 heures d’avion !',
  },
  {
    question: 'Combien pèse en moyenne un sapin de Noël naturel de 2 mètres ?',
    answer: '18 kg',
    adultOptions: ['6 kg', '11 kg', '18 kg', '27 kg', '38 kg', '55 kg'],
    kidOptions: ['2 kg', '18 kg', '60 kg', '150 kg'],
    funFact: 'À peu près 15 à 20 kg selon l’humidité !',
  },
  {
    question: 'À quelle vitesse maximale peut courir un vrai renne ?',
    answer: '80 km/h',
    adultOptions: ['35 km/h', '50 km/h', '65 km/h', '80 km/h', '95 km/h', '115 km/h'],
    kidOptions: ['15 km/h', '40 km/h', '80 km/h', '200 km/h'],
    funFact: 'Jusqu’à 80 km/h — impressionnant sur la neige !',
  },
  {
    question: 'En quelle année a été enregistrée la chanson « Petit Papa Noël » de Tino Rossi ?',
    answer: '1946',
    adultOptions: ['1928', '1937', '1946', '1954', '1962', '1971'],
    kidOptions: ['1850', '1946', '1995', '2018'],
    funFact: 'En 1946 — la chanson fête ses 80 ans en 2026 !',
  },
  {
    question: 'Combien de sapins de Noël sont vendus chaque année en France (environ) ?',
    answer: '6 millions',
    adultOptions: ['1,5 million', '3 millions', '6 millions', '12 millions', '20 millions', '35 millions'],
    kidOptions: ['50 000', '6 millions', '50 millions', '1 milliard'],
    funFact: 'Environ 5,5 à 6 millions de sapins naturels et artificiels chaque année.',
  },
  {
    question: 'Combien mesure le plus grand sapin de Noël naturel jamais enregistré (à Seattle en 1950) ?',
    answer: '67 m',
    adultOptions: ['28 m', '42 m', '54 m', '67 m', '85 m', '110 m'],
    kidOptions: ['12 m', '35 m', '67 m', '200 m'],
    funFact: '67 mètres de haut — presque la taille d’un immeuble de 20 étages !',
  },
  {
    question: 'Quelle température record a-t-on déjà mesurée en Laponie finlandaise ?',
    answer: '-51 °C',
    adultOptions: ['-28 °C', '-36 °C', '-43 °C', '-51 °C', '-62 °C', '-71 °C'],
    kidOptions: ['-5 °C', '-20 °C', '-51 °C', '-100 °C'],
    funFact: 'Record officiel de -51,5 °C à Kittilä en 1999 !',
  },
  {
    question: 'Combien coûte environ un rouleau standard de 5 mètres de papier cadeau ?',
    answer: '3 €',
    adultOptions: ['0,80 €', '1,80 €', '3 €', '5,50 €', '8,50 €', '14 €'],
    kidOptions: ['0,50 €', '3 €', '15 €', '50 €'],
    funFact: 'En moyenne autour de 2,50 € à 3,50 € le rouleau.',
  },
  {
    question: 'Combien d’années vit en moyenne un renne dans la nature ?',
    answer: '15 ans',
    adultOptions: ['5 ans', '9 ans', '15 ans', '24 ans', '35 ans', '50 ans'],
    kidOptions: ['2 ans', '15 ans', '60 ans', '120 ans'],
    funFact: 'Environ 12 à 15 ans à l’état sauvage (parfois jusqu’à 20 ans en élevage).',
  },
  {
    question: 'Combien de kilomètres d’ampoules comptent les illuminations de l’arbre géant de Rockefeller Center à New York ?',
    answer: '8 km',
    adultOptions: ['1,5 km', '3,5 km', '5,5 km', '8 km', '14 km', '25 km'],
    kidOptions: ['500 m', '8 km', '50 km', '300 km'],
    funFact: 'Plus de 50 000 LED réparties sur environ 8 km de guirlande !',
  },
  {
    question: 'En quelle année est sorti le film culte « Maman, j’ai raté l’avion » ?',
    answer: '1990',
    adultOptions: ['1982', '1986', '1990', '1994', '1998', '2003'],
    kidOptions: ['1950', '1990', '2010', '2024'],
    funFact: 'Sorti aux États-Unis en novembre 1990 !',
  },
  {
    question: 'Combien de temps dure environ le repas traditionnel du réveillon en France ?',
    answer: '3 h 30',
    adultOptions: ['1 h', '1 h 45', '2 h 30', '3 h 30', '5 h', '7 h'],
    kidOptions: ['30 min', '1 h 30', '3 h 30', '12 h'],
    funFact: 'En moyenne un peu plus de 3 h 30… parfois beaucoup plus en famille !',
  },
  {
    question: 'Combien de chocolats y a-t-il en moyenne dans un ballotin de 500 g ?',
    answer: '40',
    adultOptions: ['18', '28', '40', '56', '75', '100'],
    kidOptions: ['10', '40', '100', '300'],
    funFact: 'Autour de 35 à 45 bouchées selon la taille des pralinés !',
  },
  {
    question: 'À combien de degrés cuit-on généralement une fournée de biscuits de Noël (pain d’épices / sablés) ?',
    answer: '180 °C',
    adultOptions: ['120 °C', '140 °C', '160 °C', '180 °C', '220 °C', '260 °C'],
    kidOptions: ['60 °C', '180 °C', '350 °C', '600 °C'],
    funFact: 'Le grand classique de la pâtisserie : 180 °C pendant 10 à 12 minutes !',
  },
];

const COUNT_EMOJIS = ['🎁', '🎄', '⭐', '⛄', '🎅', '🍪', '🦌', '🧦', '🔔', '❄️'];

module.exports = {
  MOST_LIKELY_QUESTIONS,
  TRUE_FALSE_QUESTIONS,
  MELODIES,
  JUSTE_PRIX_QUESTIONS,
  COUNT_EMOJIS,
};
