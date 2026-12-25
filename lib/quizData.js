const CHRISTMAS_TRIVIA = [
  {
    question: 'Combien de rennes tirent le traîneau du Père Noël (en comptant Rodolphe) ?',
    options: ['6', '8', '9', '12'],
    answerIndex: 2,
    funFact: 'Tornade, Danseur, Furie, Fringant, Comète, Cupidon, Tonnerre, Éclair… et Rodolphe !',
  },
  {
    question: 'Quel pays est considéré comme le berceau du sapin de Noël décoré ?',
    options: ['La France', 'L’Allemagne', 'La Norvège', 'Le Canada'],
    answerIndex: 1,
    funFact: 'Les premiers sapins décorés apparaissent en Alsace / région germanique dès le XVIe siècle.',
  },
  {
    question: 'Quelle célèbre chanson de Noël a été composée à l’origine pour Thanksgiving ?',
    options: ['Douce nuit', 'Vive le vent (Jingle Bells)', 'Mon beau sapin', 'Petit Papa Noël'],
    answerIndex: 1,
    funFact: 'Écrite en 1857 par James Lord Pierpont, Jingle Bells parlait d’une course de traîneaux !',
  },
  {
    question: 'Quelle couleur porte le célèbre nez de Rodolphe le renne ?',
    options: ['Doré', 'Bleu', 'Rouge', 'Vert'],
    answerIndex: 2,
    funFact: 'Son nez rouge lumineux guide le traîneau dans le brouillard.',
  },
  {
    question: 'Quel dessert traditionnel français a la forme d’un morceau de bois ?',
    options: ['La galette des rois', 'La bûche de Noël', 'Le panettone', 'Le kouglof'],
    answerIndex: 1,
    funFact: 'Elle rappelle la grande bûche que l’on faisait brûler toute la nuit du réveillon.',
  },
  {
    question: 'Dans quel film un petit garçon nommé Kevin reste-t-il seul chez lui pour Noël ?',
    options: ['Maman, j’ai raté l’avion', 'Le Pôle Express', 'Elfe', 'Le Grinch'],
    answerIndex: 0,
    funFact: 'Sorti en 1990, c’est devenu un incontournable des fêtes !',
  },
  {
    question: 'Quelle célèbre tradition provençale régale toute la famille à la fin du repas de Noël ?',
    options: ['Les treize desserts', 'Les douze étoiles', 'Les sept pains', 'Les dix couronnes'],
    answerIndex: 0,
    funFact: 'En Provence, on sert traditionnellement 13 desserts à la veillée de Noël !',
  },
  {
    question: 'Quelle plante accroche-t-on au plafond pour s’embrasser dessous pendant les fêtes ?',
    options: ['Le houx', 'Le gui', 'Le lierre', 'Le romarin'],
    answerIndex: 1,
    funFact: 'Le gui est symbole de paix et de porte-bonheur depuis l’Antiquité.',
  },
  {
    question: 'Quel est le nom du bonhomme de neige magique dans « La Reine des Neiges » ?',
    options: ['Sven', 'Olaf', 'Flocon', 'Frosty'],
    answerIndex: 1,
    funFact: 'Olaf adore les câlins chaleureux… même s’il est fait de neige !',
  },
  {
    question: 'Dans quel village de Finlande le Père Noël a-t-il son célèbre « bureau officiel » ?',
    options: ['Helsinki', 'Rovaniemi', 'Tampere', 'Oulu'],
    answerIndex: 1,
    funFact: 'Rovaniemi se situe pile sur le cercle polaire arctique, en Laponie.',
  },
  {
    question: 'Qui chante le grand classique français « Petit Papa Noël » ?',
    options: ['Charles Trenet', 'Tino Rossi', 'Édith Piaf', 'Johnny Hallyday'],
    answerIndex: 1,
    funFact: 'Enregistré en 1946, c’est le single le plus vendu de l’histoire en France !',
  },
  {
    question: 'Combien de côtés / branches possède traditionnellement un flocon de neige ?',
    options: ['4', '5', '6', '8'],
    answerIndex: 2,
    funFact: 'À cause de la structure de la molécule d’eau, les cristaux forment toujours des hexagones.',
  },
  {
    question: 'Quel personnage vert et grognon essaie de voler Noël dans un film célèbre ?',
    options: ['Shrek', 'Le Grinch', 'Yoda', 'Hulk'],
    answerIndex: 1,
    funFact: 'Créé par Dr. Seuss en 1957, il finit par comprendre la vraie magie de Noël.',
  },
  {
    question: 'En Italie, quelle sorcière gentille apporte des cadeaux aux enfants le 6 janvier ?',
    options: ['La Befana', 'La Nonna', 'La Fata', 'La Stella'],
    answerIndex: 0,
    funFact: 'Elle laisse des friandises aux enfants sages… et du charbon en sucre aux autres !',
  },
  {
    question: 'Quelle épice donne son parfum caractéristique au pain d’épices de Noël ?',
    options: ['Le safran', 'La cannelle', 'Le basilic', 'Le paprika'],
    answerIndex: 1,
    funFact: 'Souvent accompagnée d’anis, de gingembre, de muscade et de girofle.',
  },
  {
    question: 'Quel mot utilise-t-on pour le repas festif de la veille de Noël ?',
    options: ['Le brunch', 'Le réveillon', 'La kermesse', 'Le goûter'],
    answerIndex: 1,
    funFact: '« Réveillon » vient du fait qu’on reste éveillé tard dans la nuit.',
  },
  {
    question: 'Qu’est-ce qu’on trouve dans un calendrier de l’Avent traditionnel ?',
    options: ['12 cases', '24 cases', '31 cases', '7 cases'],
    answerIndex: 1,
    funFact: 'Du 1er au 24 décembre, une petite surprise par jour pour patienter !',
  },
  {
    question: 'Quel ballet féerique raconte l’histoire d’un jouet qui prend vie le soir de Noël ?',
    options: ['Le Lac des cygnes', 'Casse-Noisette', 'Giselle', 'La Belle au bois dormant'],
    answerIndex: 1,
    funFact: 'Composé par Tchaïkovski en 1892, c’est le ballet le plus joué en décembre.',
  },
  {
    question: 'Quel fruit d’hiver à la peau orange glissait-on autrefois dans les souliers des enfants ?',
    options: ['La mangue', 'La clémentine / l’orange', 'Le kiwi', 'La pêche'],
    answerIndex: 1,
    funFact: 'À l’époque, une orange en plein hiver était un cadeau rare et précieux !',
  },
  {
    question: 'En espagnol, comment dit-on « Joyeux Noël » ?',
    options: ['Buon Natale', 'Feliz Navidad', 'Frohe Weihnachten', 'Boas Festas'],
    answerIndex: 1,
    funFact: 'Rendu inoubliable par la chanson de José Feliciano !',
  },
];

module.exports = { CHRISTMAS_TRIVIA };
