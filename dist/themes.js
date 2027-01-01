const teamThemes = [
  {
    "id": "arsenal",
    "code": 3,
    "name": "Arsenal",
    "ground": "Emirates Stadium",
    "accent": "#ff5869",
    "secondary": "#efe5c9",
    "kit": "#db0007",
    "kitDeep": "#8c0005",
    "crest": "team-assets/3.png",
    "photo": "team-assets/3.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:London_Emirates_Stadium_arsenal.jpg"
    },
    "league": "premier-league",
    "fotmob": 9825
  },
  {
    "id": "aston-villa",
    "code": 7,
    "name": "Aston Villa",
    "ground": "Villa Park",
    "accent": "#9bd7ef",
    "secondary": "#922e56",
    "kit": "#7a1f45",
    "kitDeep": "#4d0f2a",
    "crest": "team-assets/7.png",
    "photo": "team-assets/7.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Birmingham_aston_villa_park_stadium.jpg"
    },
    "league": "premier-league",
    "fotmob": 10252
  },
  {
    "id": "bournemouth",
    "code": 91,
    "name": "Bournemouth",
    "ground": "Vitality Stadium",
    "accent": "#fa6a70",
    "secondary": "#16181b",
    "kit": "#c8161d",
    "kitDeep": "#1a0506",
    "crest": "team-assets/91.png",
    "photo": "team-assets/91.webp",
    "credit": {
      "author": "Matthew Jackson",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Deancourt_14092013_vblackpool.jpg"
    },
    "league": "premier-league",
    "fotmob": 8678
  },
  {
    "id": "brentford",
    "code": 94,
    "name": "Brentford",
    "ground": "Gtech Community Stadium",
    "accent": "#ff6574",
    "secondary": "#f1edf0",
    "kit": "#d20000",
    "kitDeep": "#860000",
    "crest": "team-assets/94.png",
    "photo": "team-assets/94.webp",
    "credit": {
      "author": "AndyScott",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Brentford_Community_Stadium_2020.jpg"
    },
    "league": "premier-league",
    "fotmob": 9937
  },
  {
    "id": "brighton",
    "code": 36,
    "name": "Brighton & Hove Albion",
    "ground": "American Express Stadium",
    "accent": "#69baff",
    "secondary": "#f8faff",
    "kit": "#0057b8",
    "kitDeep": "#003674",
    "crest": "team-assets/36.png",
    "photo": "team-assets/36.webp",
    "credit": {
      "author": "Barbara van Cleve",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Amex_Community_Stadium.jpg"
    },
    "league": "premier-league",
    "fotmob": 10204,
    "press": [
      "Brighton"
    ]
  },
  {
    "id": "chelsea",
    "code": 8,
    "name": "Chelsea",
    "ground": "Stamford Bridge",
    "accent": "#759bff",
    "secondary": "#2345ac",
    "kit": "#0a3ea6",
    "kitDeep": "#06246a",
    "crest": "team-assets/8.png",
    "photo": "team-assets/8.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:London_Stamford_Bridge.jpg"
    },
    "league": "premier-league",
    "fotmob": 8455
  },
  {
    "id": "coventry-city",
    "code": 9,
    "name": "Coventry City",
    "ground": "Coventry Building Society Arena",
    "accent": "#8dd2f1",
    "secondary": "#153c64",
    "kit": "#4aa8e0",
    "kitDeep": "#1c6ea3",
    "crest": "team-assets/9.png",
    "photo": "team-assets/9.webp",
    "credit": {
      "author": "Amakuru",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Coventry_Derby_October_2021_-_2.jpg"
    },
    "league": "premier-league",
    "fotmob": 8669,
    "press": [
      "Coventry"
    ]
  },
  {
    "id": "crystal-palace",
    "code": 31,
    "name": "Crystal Palace",
    "ground": "Selhurst Park",
    "accent": "#709aff",
    "secondary": "#ef445a",
    "kit": "#1b458f",
    "kitDeep": "#c4122e",
    "crest": "team-assets/31.png",
    "photo": "team-assets/31.webp",
    "credit": {
      "author": "Arne Müseler from Salzburg, AT",
      "license": "CC BY-SA 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:2023_09_09_arne_mueseler_17_18_07_00743-Verbessert-RR_(53283239217).jpg"
    },
    "league": "premier-league",
    "fotmob": 9826,
    "press": [
      "Palace"
    ]
  },
  {
    "id": "everton",
    "code": 11,
    "name": "Everton",
    "ground": "Hill Dickinson Stadium",
    "accent": "#7099ff",
    "secondary": "#e6edf9",
    "kit": "#1c3fa8",
    "kitDeep": "#0e2470",
    "crest": "team-assets/11.png",
    "photo": "team-assets/11.webp",
    "credit": {
      "author": "David Dixon",
      "license": "CC BY-SA 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Hill_Dickinson_Stadium,_Liverpool_Waterfront_-_geograph.org.uk_-_8170881.jpg"
    },
    "league": "premier-league",
    "fotmob": 8668
  },
  {
    "id": "fulham",
    "code": 54,
    "name": "Fulham",
    "ground": "Craven Cottage",
    "accent": "#f2f1ec",
    "secondary": "#252628",
    "kit": "#3a3d43",
    "kitDeep": "#0d0e10",
    "crest": "team-assets/54.png",
    "photo": "team-assets/54.webp",
    "credit": {
      "author": "Quintin Soloviev",
      "license": "CC BY 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Craven_Cottage_(Fulham).jpg"
    },
    "league": "premier-league",
    "fotmob": 9879
  },
  {
    "id": "hull-city",
    "code": 88,
    "name": "Hull City",
    "ground": "MKM Stadium",
    "accent": "#ffb845",
    "secondary": "#212023",
    "kit": "#f18a01",
    "kitDeep": "#a85c00",
    "crest": "team-assets/88.png",
    "photo": "team-assets/88.webp",
    "credit": {
      "author": "David Brown",
      "license": "CC BY-SA 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Match_day_at_the_KC_Stadium_-_geograph.org.uk_-_1497910.jpg"
    },
    "league": "premier-league",
    "fotmob": 8667,
    "press": [
      "Hull"
    ]
  },
  {
    "id": "ipswich-town",
    "code": 40,
    "name": "Ipswich Town",
    "ground": "Portman Road",
    "accent": "#77aaff",
    "secondary": "#cf4249",
    "kit": "#2450a4",
    "kitDeep": "#132e66",
    "crest": "team-assets/40.png",
    "photo": "team-assets/40.webp",
    "credit": {
      "author": "John Fielding from Norwich, UK",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Portman_Road_aerial_(cropped).jpg"
    },
    "league": "premier-league",
    "fotmob": 9902,
    "press": [
      "Ipswich"
    ]
  },
  {
    "id": "leeds-united",
    "code": 2,
    "name": "Leeds United",
    "ground": "Elland Road",
    "accent": "#fff9e8",
    "secondary": "#f1c92c",
    "kit": "#ffcd00",
    "kitDeep": "#1d428a",
    "crest": "team-assets/2.png",
    "photo": "team-assets/2.webp",
    "credit": {
      "author": "chillilogic.com",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Leeds_United_-_31559864360.jpg"
    },
    "league": "premier-league",
    "fotmob": 8463,
    "press": [
      "Leeds"
    ]
  },
  {
    "id": "liverpool",
    "code": 14,
    "name": "Liverpool",
    "ground": "Anfield",
    "accent": "#ff596e",
    "secondary": "#aa172d",
    "kit": "#c8102e",
    "kitDeep": "#7d0a1d",
    "crest": "team-assets/14.png",
    "photo": "team-assets/14.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Liverpool_anfield_road_stadium.jpg"
    },
    "league": "premier-league",
    "fotmob": 8650
  },
  {
    "id": "manchester-city",
    "code": 43,
    "name": "Manchester City",
    "ground": "Etihad Stadium",
    "accent": "#90d1ef",
    "secondary": "#183b64",
    "kit": "#6cabdd",
    "kitDeep": "#1c2c5b",
    "crest": "team-assets/43.png",
    "photo": "team-assets/43.webp",
    "credit": {
      "author": "Arne Müseler, cropped by Blackcat",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:City_of_Manchester_Stadium_2023_cropped.jpg"
    },
    "league": "premier-league",
    "fotmob": 8456,
    "press": [
      "Man City",
      "ManCity"
    ]
  },
  {
    "id": "manchester-united",
    "code": 1,
    "name": "Manchester United",
    "ground": "Old Trafford",
    "accent": "#ff737c",
    "secondary": "#9e283e",
    "kit": "#c8102e",
    "kitDeep": "#7a0a1c",
    "crest": "team-assets/1.png",
    "photo": "old-trafford-panorama.jpg",
    "splash": "old-trafford-stands.jpg",
    "league": "premier-league",
    "fotmob": 10260,
    "press": [
      "Man United",
      "Man Utd",
      "ManUnited"
    ]
  },
  {
    "id": "newcastle-united",
    "code": 4,
    "name": "Newcastle United",
    "ground": "St James’ Park",
    "accent": "#e8eaed",
    "secondary": "#25282d",
    "kit": "#3a4049",
    "kitDeep": "#0f1114",
    "crest": "team-assets/4.png",
    "photo": "team-assets/4.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Newcastle_st-james-park_stadium.jpg"
    },
    "league": "premier-league",
    "fotmob": 10261,
    "press": [
      "Newcastle"
    ]
  },
  {
    "id": "nottingham-forest",
    "code": 17,
    "name": "Nottingham Forest",
    "ground": "City Ground",
    "accent": "#ff6970",
    "secondary": "#faf5ee",
    "kit": "#d3122a",
    "kitDeep": "#85091a",
    "crest": "team-assets/17.png",
    "photo": "team-assets/17.webp",
    "credit": {
      "author": "Stadisimo",
      "license": "CC BY 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:CityGroundFromAboveTrentBridgeCricketGround.jpg"
    },
    "league": "premier-league",
    "fotmob": 10203,
    "press": [
      "Nottm Forest",
      "Forest"
    ]
  },
  {
    "id": "sunderland",
    "code": 56,
    "name": "Sunderland",
    "ground": "Stadium of Light",
    "accent": "#ff7581",
    "secondary": "#f3f0ee",
    "kit": "#dc1f2e",
    "kitDeep": "#8f101b",
    "crest": "team-assets/56.png",
    "photo": "team-assets/56.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Sunderland_stadium_of_light.jpg"
    },
    "league": "premier-league",
    "fotmob": 8472
  },
  {
    "id": "tottenham-hotspur",
    "code": 6,
    "name": "Tottenham Hotspur",
    "ground": "Tottenham Hotspur Stadium",
    "accent": "#edf3ff",
    "secondary": "#27385e",
    "kit": "#1b2c60",
    "kitDeep": "#0b1430",
    "crest": "team-assets/6.png",
    "photo": "team-assets/6.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:London_Tottenham_Hotspur_Stadium.jpg"
    },
    "league": "premier-league",
    "fotmob": 8586,
    "press": [
      "Tottenham",
      "Spurs"
    ]
  },
  {
    "id": "athletic-club",
    "code": 8315,
    "name": "Athletic Club",
    "ground": "San Mamés",
    "accent": "#ff5f63",
    "secondary": "#f4f0ea",
    "kit": "#d8141f",
    "kitDeep": "#7e0b12",
    "crest": "team-assets/8315.png",
    "league": "laliga",
    "also": "Bilbao",
    "photo": "team-assets/8315.webp",
    "credit": {
      "author": "Marco Almbauer",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Panorama_im_San_Mam%C3%A9s_Stadion.jpg"
    },
    "press": [
      "Athletic Bilbao"
    ]
  },
  {
    "id": "atletico-madrid",
    "code": 9906,
    "name": "Atlético Madrid",
    "ground": "Riyadh Air Metropolitano",
    "accent": "#ff6b66",
    "secondary": "#2a3f8f",
    "kit": "#cb3524",
    "kitDeep": "#272e61",
    "crest": "team-assets/9906.png",
    "league": "laliga",
    "photo": "team-assets/9906.webp",
    "credit": {
      "author": "Elwin594",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:View_from_the_north_stand.jpg"
    },
    "press": [
      "Atlético",
      "Atleti"
    ]
  },
  {
    "id": "barcelona",
    "code": 8634,
    "name": "Barcelona",
    "ground": "Spotify Camp Nou",
    "accent": "#ffc94d",
    "secondary": "#a50044",
    "kit": "#a50044",
    "kitDeep": "#004d98",
    "crest": "team-assets/8634.png",
    "league": "laliga",
    "photo": "team-assets/8634.webp",
    "credit": {
      "author": "IonutDragu",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Barcelona_-_panoramio_(432).jpg"
    },
    "press": [
      "Barça"
    ]
  },
  {
    "id": "celta-vigo",
    "code": 9910,
    "name": "Celta Vigo",
    "ground": "Balaídos",
    "accent": "#9dd3f5",
    "secondary": "#e5254e",
    "kit": "#8ac3ee",
    "kitDeep": "#2f74a8",
    "crest": "team-assets/9910.png",
    "league": "laliga",
    "photo": "team-assets/9910.webp",
    "credit": {
      "author": "Estevoaei",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Estadio_Abanca_Bala%C3%ADdos.jpg"
    },
    "press": [
      "Celta"
    ]
  },
  {
    "id": "deportivo-a-coruna",
    "code": 9783,
    "name": "Deportivo A Coruña",
    "ground": "Riazor",
    "accent": "#6fb1ff",
    "secondary": "#f4f6fb",
    "kit": "#1c5fc0",
    "kitDeep": "#0a3478",
    "crest": "team-assets/9783.png",
    "league": "laliga",
    "also": "La Coruña",
    "photo": "team-assets/9783.webp",
    "credit": {
      "author": "HausOf_Diegoo from Caracas, Venezuela",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Estadio_de_Riazor_-_2.jpg"
    },
    "press": [
      "Deportivo La Coruña",
      "Deportivo de La Coruña",
      "Dépor"
    ]
  },
  {
    "id": "deportivo-alaves",
    "code": 9866,
    "name": "Deportivo Alavés",
    "ground": "Mendizorroza",
    "accent": "#78a6ff",
    "secondary": "#f2f5fb",
    "kit": "#0a3fa4",
    "kitDeep": "#062461",
    "crest": "team-assets/9866.png",
    "league": "laliga",
    "photo": "team-assets/9866.webp",
    "credit": {
      "author": "Aitorval",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Mendizorrotza.jpg"
    },
    "press": [
      "Alavés"
    ]
  },
  {
    "id": "elche",
    "code": 10268,
    "name": "Elche",
    "ground": "Estadio Martínez Valero",
    "accent": "#4fd18b",
    "secondary": "#f3f5f1",
    "kit": "#0a7a3d",
    "kitDeep": "#04401f",
    "crest": "team-assets/10268.png",
    "league": "laliga",
    "photo": "team-assets/10268.webp",
    "credit": {
      "author": "Magicloren",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Vista_interior_del_estadio_Mart%C3%ADnez_Valero.jpg"
    }
  },
  {
    "id": "espanyol",
    "code": 8558,
    "name": "Espanyol",
    "ground": "RCDE Stadium",
    "accent": "#74aeff",
    "secondary": "#f3f6fb",
    "kit": "#1673c9",
    "kitDeep": "#0a3f78",
    "crest": "team-assets/8558.png",
    "league": "laliga",
    "photo": "team-assets/8558.webp",
    "credit": {
      "author": "RCD Espanyol de Barcelona",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stage_Front_Stadium.jpg"
    }
  },
  {
    "id": "getafe",
    "code": 8305,
    "name": "Getafe",
    "ground": "Coliseum",
    "accent": "#6c9dff",
    "secondary": "#e04a55",
    "kit": "#0a4bb3",
    "kitDeep": "#062b6b",
    "crest": "team-assets/8305.png",
    "league": "laliga",
    "photo": "team-assets/8305.webp",
    "credit": {
      "author": "Vincenzo.togni",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:The_Coliseum_Alfonso_P%C3%A9rez_in_2018.jpg"
    }
  },
  {
    "id": "levante",
    "code": 8581,
    "name": "Levante",
    "ground": "Ciutat de València",
    "accent": "#ff7396",
    "secondary": "#21479b",
    "kit": "#b4053f",
    "kitDeep": "#15377f",
    "crest": "team-assets/8581.png",
    "league": "laliga",
    "photo": "team-assets/8581.webp",
    "credit": {
      "author": "Francesc Fort",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Estadi_Ciutat_de_Val%C3%A8ncia_interior_2.jpg"
    }
  },
  {
    "id": "malaga",
    "code": 9864,
    "name": "Málaga",
    "ground": "La Rosaleda",
    "accent": "#7cc4ff",
    "secondary": "#f3f7fb",
    "kit": "#3f8fd6",
    "kitDeep": "#174f86",
    "crest": "team-assets/9864.png",
    "league": "laliga",
    "photo": "team-assets/9864.webp",
    "credit": {
      "author": "Leo Hidalgo (@yompyHERE)",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:La_Rosaleda_2014.jpg"
    }
  },
  {
    "id": "osasuna",
    "code": 8371,
    "name": "Osasuna",
    "ground": "El Sadar",
    "accent": "#ff6672",
    "secondary": "#1d2b52",
    "kit": "#c8102e",
    "kitDeep": "#0f1c3f",
    "crest": "team-assets/8371.png",
    "league": "laliga",
    "photo": "team-assets/8371.webp",
    "credit": {
      "author": "Visma17",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Estadio_El_Sadar.jpg"
    }
  },
  {
    "id": "racing-santander",
    "code": 8696,
    "name": "Racing Santander",
    "ground": "El Sardinero",
    "accent": "#58cf7f",
    "secondary": "#f2f4ef",
    "kit": "#16803a",
    "kitDeep": "#0a4520",
    "crest": "team-assets/8696.png",
    "league": "laliga",
    "photo": "team-assets/8696.webp",
    "credit": {
      "author": "Edubermu99",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Fotograf%C3%ADa_Eduardo_Berm%C3%BAdez_para_los_Campos_de_Sport_de_El_Sardinero.jpg"
    },
    "press": [
      "Racing de Santander"
    ]
  },
  {
    "id": "rayo-vallecano",
    "code": 8370,
    "name": "Rayo Vallecano",
    "ground": "Estadio de Vallecas",
    "accent": "#ff6668",
    "secondary": "#f5f2ec",
    "kit": "#d9222a",
    "kitDeep": "#7c0f14",
    "crest": "team-assets/8370.png",
    "league": "laliga",
    "photo": "team-assets/8370.webp",
    "credit": {
      "author": "4theliberty",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Estadio_de_Vallecas_18_de_febrero_de_2025.jpg"
    },
    "press": [
      "Rayo"
    ]
  },
  {
    "id": "real-betis",
    "code": 8603,
    "name": "Real Betis",
    "ground": "La Cartuja",
    "accent": "#3fd08a",
    "secondary": "#f4f3ea",
    "kit": "#0a9650",
    "kitDeep": "#045a2e",
    "crest": "team-assets/8603.png",
    "league": "laliga",
    "also": "Seville",
    "photo": "team-assets/8603.webp",
    "credit": {
      "author": "Junta de Andalucía",
      "license": "CC BY-SA 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:2022_04_23_Final_Copa_del_Rey_-_52029693108.jpg"
    },
    "press": [
      "Betis"
    ]
  },
  {
    "id": "real-madrid",
    "code": 8633,
    "name": "Real Madrid",
    "ground": "Santiago Bernabéu",
    "accent": "#f3d58a",
    "secondary": "#e9edf7",
    "kit": "#31407f",
    "kitDeep": "#141b3f",
    "crest": "team-assets/8633.png",
    "league": "laliga",
    "photo": "team-assets/8633.webp",
    "credit": {
      "author": "Badefa",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Estadio_Santiago_Bernab%C3%A9u_%E2%80%94_Real_Madrid_Juvenil_A_-_Santiago_Wanderers_Sub-20_(Intercontinental_Sub-20_2026)_%E2%80%94_R%C3%A9cord_de_asistencia_en_un_partido_de_juveniles.jpg"
    }
  },
  {
    "id": "real-sociedad",
    "code": 8560,
    "name": "Real Sociedad",
    "ground": "Anoeta",
    "accent": "#78b0ff",
    "secondary": "#f3f6fb",
    "kit": "#0a5ab4",
    "kitDeep": "#053269",
    "crest": "team-assets/8560.png",
    "league": "laliga",
    "photo": "team-assets/8560.webp",
    "credit": {
      "author": "Bhgh543bgf",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Anoeta_estadioa_10,_Donostia,_Gipuzkoa,_Euskal_Herria.jpg"
    }
  },
  {
    "id": "sevilla",
    "code": 8302,
    "name": "Sevilla",
    "ground": "Ramón Sánchez-Pizjuán",
    "accent": "#ff6a6f",
    "secondary": "#f6f1ea",
    "kit": "#d4121c",
    "kitDeep": "#750a10",
    "crest": "team-assets/8302.png",
    "league": "laliga",
    "also": "Seville",
    "photo": "team-assets/8302.webp",
    "credit": {
      "author": "CarlosVdeHabsburgo",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Estadio_Ram%C3%B3n_S%C3%A1nchez-Pizju%C3%A1n_01.jpg"
    }
  },
  {
    "id": "valencia",
    "code": 10267,
    "name": "Valencia",
    "ground": "Mestalla",
    "accent": "#ffa04a",
    "secondary": "#23201d",
    "kit": "#ee7d16",
    "kitDeep": "#9a4c05",
    "crest": "team-assets/10267.png",
    "league": "laliga",
    "photo": "team-assets/10267.webp",
    "credit": {
      "author": "Anidae",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Panorama_del_Mestalla_antes_del_partido_Valencia-Barcelona_LaLiga_2023-2024.jpg"
    }
  },
  {
    "id": "villarreal",
    "code": 10205,
    "name": "Villarreal",
    "ground": "Estadio de la Cerámica",
    "accent": "#ffe14a",
    "secondary": "#1c5ba8",
    "kit": "#ffd900",
    "kitDeep": "#a88400",
    "crest": "team-assets/10205.png",
    "league": "laliga",
    "photo": "team-assets/10205.webp",
    "credit": {
      "author": "Frank94Rock",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:ESTADIO3.jpg"
    }
  },
  {
    "id": "koln",
    "code": 8722,
    "name": "1. FC Köln",
    "ground": "RheinEnergieStadion",
    "accent": "#ff6a6c",
    "secondary": "#f5f2ee",
    "kit": "#dc1a22",
    "kitDeep": "#7a0d12",
    "crest": "team-assets/8722.png",
    "league": "bundesliga",
    "also": "Cologne",
    "photo": "team-assets/8722.webp",
    "credit": {
      "author": "CEphoto, Uwe Aranas",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Cologne-Germany_RheinEnergieStadion-02.jpg"
    },
    "press": [
      "FC Köln",
      "Köln",
      "Cologne"
    ]
  },
  {
    "id": "augsburg",
    "code": 8406,
    "name": "Augsburg",
    "ground": "WWK Arena",
    "accent": "#ff7a70",
    "secondary": "#46a35e",
    "kit": "#ba3733",
    "kitDeep": "#6e1f1c",
    "crest": "team-assets/8406.png",
    "league": "bundesliga",
    "photo": "team-assets/8406.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Germany_augsburg_stadium_wwk_arena.jpg"
    }
  },
  {
    "id": "bayer-leverkusen",
    "code": 8178,
    "name": "Bayer Leverkusen",
    "ground": "BayArena",
    "accent": "#ff6a62",
    "secondary": "#1b1a1c",
    "kit": "#e32221",
    "kitDeep": "#1a1113",
    "crest": "team-assets/8178.png",
    "league": "bundesliga",
    "photo": "team-assets/8178.webp",
    "credit": {
      "author": "Partonez",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:BayArena_from_Grass_Level.jpg"
    },
    "press": [
      "Leverkusen"
    ]
  },
  {
    "id": "bayern-munchen",
    "code": 9823,
    "name": "Bayern München",
    "ground": "Allianz Arena",
    "accent": "#ff6580",
    "secondary": "#2a6db8",
    "kit": "#dc052d",
    "kitDeep": "#7b0620",
    "crest": "team-assets/9823.png",
    "league": "bundesliga",
    "also": "Munich",
    "photo": "team-assets/9823.webp",
    "credit": {
      "author": "Franci Ravnikar",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/",
      "source": "https://commons.wikimedia.org/wiki/File:Allianz_Arena_inside,_2008.jpg"
    },
    "press": [
      "Bayern Munich",
      "Bayern"
    ]
  },
  {
    "id": "borussia-dortmund",
    "code": 9789,
    "name": "Borussia Dortmund",
    "ground": "Signal Iduna Park",
    "accent": "#ffe43d",
    "secondary": "#1c1b17",
    "kit": "#fde100",
    "kitDeep": "#a68f00",
    "crest": "team-assets/9789.png",
    "league": "bundesliga",
    "photo": "team-assets/9789.webp",
    "credit": {
      "author": "Marvin Ronsdorf",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Signal_Iduna_Park,_Dortmund,_Germany_(Unsplash).jpg"
    },
    "press": [
      "Dortmund",
      "BVB"
    ]
  },
  {
    "id": "borussia-monchengladbach",
    "code": 9788,
    "name": "Borussia Mönchengladbach",
    "ground": "Borussia-Park",
    "accent": "#5fd89b",
    "secondary": "#f1f3f1",
    "kit": "#1d8a55",
    "kitDeep": "#0c0f0d",
    "crest": "team-assets/9788.png",
    "league": "bundesliga",
    "also": "Gladbach",
    "photo": "team-assets/9788.webp",
    "credit": {
      "author": "Käthe u. Bernd Limburg, www.limburg-bernd.de",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Stadion_im_Borussiapark_01.JPG"
    },
    "press": [
      "Mönchengladbach",
      "Gladbach"
    ]
  },
  {
    "id": "eintracht-frankfurt",
    "code": 9810,
    "name": "Eintracht Frankfurt",
    "ground": "Deutsche Bank Park",
    "accent": "#ff6b6b",
    "secondary": "#eef0f2",
    "kit": "#c61421",
    "kitDeep": "#17090b",
    "crest": "team-assets/9810.png",
    "league": "bundesliga",
    "photo": "team-assets/9810.webp",
    "credit": {
      "author": "Vasyatka1",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Aerial_view_of_Commerzbank-Arena.jpg"
    },
    "press": [
      "Frankfurt"
    ]
  },
  {
    "id": "elversberg",
    "code": 8232,
    "name": "Elversberg",
    "ground": "Ursapharm-Arena",
    "accent": "#e6eaee",
    "secondary": "#2b2d31",
    "kit": "#3c4046",
    "kitDeep": "#0f1012",
    "crest": "team-assets/8232.png",
    "league": "bundesliga",
    "photo": "team-assets/8232.webp",
    "credit": {
      "author": "Simon Mannweiler",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:2024-10-26_SVE-HSV_(01).jpg"
    }
  },
  {
    "id": "freiburg",
    "code": 8358,
    "name": "Freiburg",
    "ground": "Europa-Park Stadion",
    "accent": "#ff6a70",
    "secondary": "#f1efeb",
    "kit": "#c4161f",
    "kitDeep": "#1b0b0d",
    "crest": "team-assets/8358.png",
    "league": "bundesliga",
    "photo": "team-assets/8358.webp",
    "credit": {
      "author": "Andreas Schwarzkopf",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Europa_Park_Stadion_in_Freiburg_mit_Namen_und_Z%C3%A4pfleh%C3%BCtte.jpg"
    }
  },
  {
    "id": "hamburger-sv",
    "code": 9790,
    "name": "Hamburger SV",
    "ground": "Volksparkstadion",
    "accent": "#78b2ff",
    "secondary": "#f5f7fa",
    "kit": "#1259a8",
    "kitDeep": "#0a2f5e",
    "crest": "team-assets/9790.png",
    "league": "bundesliga",
    "also": "Hamburg",
    "photo": "team-assets/9790.webp",
    "credit": {
      "author": "Arne Müseler",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Germany_hamburg_volksparkstadion.jpg"
    },
    "press": [
      "Hamburg",
      "HSV"
    ]
  },
  {
    "id": "hoffenheim",
    "code": 8226,
    "name": "Hoffenheim",
    "ground": "SNP Arena",
    "accent": "#6fb2ff",
    "secondary": "#f4f7fb",
    "kit": "#1c63b7",
    "kitDeep": "#0c3768",
    "crest": "team-assets/8226.png",
    "league": "bundesliga",
    "photo": "team-assets/8226.webp",
    "credit": {
      "author": "Lacu Schienred",
      "license": "CC BY-SA 3.0 de",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/de/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Hoffenheim_CL.jpg"
    }
  },
  {
    "id": "mainz-05",
    "code": 9905,
    "name": "Mainz 05",
    "ground": "Mewa Arena",
    "accent": "#ff6b72",
    "secondary": "#f5f1ee",
    "kit": "#c3141e",
    "kitDeep": "#700b12",
    "crest": "team-assets/9905.png",
    "league": "bundesliga",
    "photo": "team-assets/9905.webp",
    "credit": {
      "author": "Ungry Young Man from Vienna, Austria",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Coface-Arena_(8208664309).jpg"
    },
    "press": [
      "Mainz"
    ]
  },
  {
    "id": "paderborn",
    "code": 8460,
    "name": "Paderborn",
    "ground": "Home Deluxe Arena",
    "accent": "#74aaff",
    "secondary": "#171a20",
    "kit": "#0f55ad",
    "kitDeep": "#0a1c38",
    "crest": "team-assets/8460.png",
    "league": "bundesliga",
    "photo": "team-assets/8460.webp",
    "credit": {
      "author": "SW1907",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Benteler-Arena_Paderborn_von_oben_2015.jpg"
    }
  },
  {
    "id": "rb-leipzig",
    "code": 178475,
    "name": "RB Leipzig",
    "ground": "Red Bull Arena",
    "accent": "#ff5f72",
    "secondary": "#f4f5f8",
    "kit": "#d3113a",
    "kitDeep": "#0c2044",
    "crest": "team-assets/178475.png",
    "league": "bundesliga",
    "photo": "team-assets/178475.webp",
    "credit": {
      "author": "Markus Unger",
      "license": "CC BY 2.5",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.5",
      "source": "https://commons.wikimedia.org/wiki/File:Red_Bull_Arena_Panorama_cropped.jpg"
    },
    "press": [
      "Leipzig"
    ]
  },
  {
    "id": "schalke-04",
    "code": 10189,
    "name": "Schalke 04",
    "ground": "Veltins-Arena",
    "accent": "#6fa4ff",
    "secondary": "#f3f6fc",
    "kit": "#0b4fae",
    "kitDeep": "#062c66",
    "crest": "team-assets/10189.png",
    "league": "bundesliga",
    "photo": "team-assets/10189.webp",
    "credit": {
      "author": "Walter Koch",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Veltins-arena-2016.jpg"
    },
    "press": [
      "Schalke"
    ]
  },
  {
    "id": "union-berlin",
    "code": 8149,
    "name": "Union Berlin",
    "ground": "An der Alten Försterei",
    "accent": "#ff6a5c",
    "secondary": "#f7d23e",
    "kit": "#e1121a",
    "kitDeep": "#7f0a0f",
    "crest": "team-assets/8149.png",
    "league": "bundesliga",
    "photo": "team-assets/8149.webp",
    "credit": {
      "author": "LR.127",
      "license": "CC BY 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stadion_An_der_Alten_F%C3%B6rsterei_stadium_in_Berlin,_Germany,_1_-_May_2025.jpg"
    },
    "press": [
      "Union"
    ]
  },
  {
    "id": "vfb-stuttgart",
    "code": 10269,
    "name": "VfB Stuttgart",
    "ground": "MHPArena",
    "accent": "#ff6464",
    "secondary": "#f7d94c",
    "kit": "#e32219",
    "kitDeep": "#7d120d",
    "crest": "team-assets/10269.png",
    "league": "bundesliga",
    "photo": "team-assets/10269.webp",
    "credit": {
      "author": "w41di290",
      "license": "CC BY 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:VfB_Stuttgart_-_Hannover_96_-_panoramio_(12).jpg"
    },
    "press": [
      "Stuttgart"
    ]
  },
  {
    "id": "werder-bremen",
    "code": 8697,
    "name": "Werder Bremen",
    "ground": "Weserstadion",
    "accent": "#3ed495",
    "secondary": "#f3f6f2",
    "kit": "#0f9253",
    "kitDeep": "#07522e",
    "crest": "team-assets/8697.png",
    "league": "bundesliga",
    "photo": "team-assets/8697.webp",
    "credit": {
      "author": "Vincenzo.togni",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:The_Weser_Stadium_during_a_Bundesliga_match_between_Werder_Bremen_and_VfB_Stuttgart_(2022).jpg"
    },
    "press": [
      "Werder",
      "Bremen"
    ]
  },
  {
    "id": "atalanta",
    "code": 8524,
    "name": "Atalanta",
    "ground": "New Balance Arena",
    "accent": "#73aeff",
    "secondary": "#17191d",
    "kit": "#1f6bbd",
    "kitDeep": "#0d1420",
    "crest": "team-assets/8524.png",
    "league": "serie-a",
    "photo": "team-assets/8524.webp",
    "credit": {
      "author": "Vincenzo.togni",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:The_Gewiss_Stadium_in_2020.jpg"
    }
  },
  {
    "id": "bologna",
    "code": 9857,
    "name": "Bologna",
    "ground": "Stadio Renato Dall’Ara",
    "accent": "#ff7072",
    "secondary": "#26407e",
    "kit": "#a51f2f",
    "kitDeep": "#1a2c5c",
    "crest": "team-assets/9857.png",
    "league": "serie-a",
    "photo": "team-assets/9857.webp",
    "credit": {
      "author": "Vincenzo.togni",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:The_Stadio_Renato_Dall%E2%80%98Ara_during_a_Serie_A_match_between_Bologna_FC_and_UC_Sampdoria.jpg"
    }
  },
  {
    "id": "cagliari",
    "code": 8529,
    "name": "Cagliari",
    "ground": "Unipol Domus",
    "accent": "#ff7078",
    "secondary": "#24417c",
    "kit": "#b01f33",
    "kitDeep": "#152a55",
    "crest": "team-assets/8529.png",
    "league": "serie-a",
    "photo": "team-assets/8529.webp",
    "credit": {
      "author": "Sandrino 14",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Unipol_Domus_from_Distinti_2026.jpg"
    }
  },
  {
    "id": "como",
    "code": 10171,
    "name": "Como",
    "ground": "Stadio Giuseppe Sinigaglia",
    "accent": "#6fbaff",
    "secondary": "#f1f5f9",
    "kit": "#1566b5",
    "kitDeep": "#0a3766",
    "crest": "team-assets/10171.png",
    "league": "serie-a",
    "photo": "team-assets/10171.webp",
    "credit": {
      "author": "Kaitu",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Stadium_Giuseppe_Sinigaglia_seen_from_Monte_Croce.jpg"
    }
  },
  {
    "id": "fiorentina",
    "code": 8535,
    "name": "Fiorentina",
    "ground": "Stadio Artemio Franchi",
    "accent": "#b79bff",
    "secondary": "#e6394a",
    "kit": "#5b2b91",
    "kitDeep": "#32154f",
    "crest": "team-assets/8535.png",
    "league": "serie-a",
    "photo": "team-assets/8535.webp",
    "credit": {
      "author": "Sailko",
      "license": "CC BY 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Firenze,_stadio_artemio_franchi,_campo_da_gioco,_05.jpg"
    }
  },
  {
    "id": "frosinone",
    "code": 9891,
    "name": "Frosinone",
    "ground": "Stadio Benito Stirpe",
    "accent": "#ffd64a",
    "secondary": "#2463ad",
    "kit": "#f5c400",
    "kitDeep": "#a47f00",
    "crest": "team-assets/9891.png",
    "league": "serie-a",
    "photo": "team-assets/9891.webp",
    "credit": {
      "author": "Antonio Ferentini",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Benito_stirpe_stadium_night_af.jpg"
    }
  },
  {
    "id": "genoa",
    "code": 10233,
    "name": "Genoa",
    "ground": "Stadio Luigi Ferraris",
    "accent": "#ff7373",
    "secondary": "#1b2d55",
    "kit": "#b0182a",
    "kitDeep": "#12213f",
    "crest": "team-assets/10233.png",
    "league": "serie-a",
    "photo": "team-assets/10233.webp",
    "credit": {
      "author": "Gabriel Rinaldi",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stadio_Luigi_Ferraris_di_Genova.jpg"
    }
  },
  {
    "id": "inter",
    "code": 8636,
    "name": "Inter",
    "ground": "San Siro",
    "accent": "#6ca3ff",
    "secondary": "#15171c",
    "kit": "#0f57c4",
    "kitDeep": "#0a1020",
    "crest": "team-assets/8636.png",
    "league": "serie-a",
    "also": "Internazionale Milan",
    "photo": "team-assets/8636.webp",
    "credit": {
      "author": "Zakarie Faibis",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:San_Siro_Stadium_01.jpg"
    },
    "press": [
      "Inter Milan"
    ]
  },
  {
    "id": "juventus",
    "code": 9885,
    "name": "Juventus",
    "ground": "Allianz Stadium",
    "accent": "#f1f1ee",
    "secondary": "#1b1c1f",
    "kit": "#35373c",
    "kitDeep": "#0c0d0f",
    "crest": "team-assets/9885.png",
    "league": "serie-a",
    "photo": "team-assets/9885.webp",
    "credit": {
      "author": "Gabriele Barberis",
      "license": "CC BY-SA 3.0 it",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/it/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Inside_Juventus_Stadium_(3).jpg"
    },
    "press": [
      "Juve"
    ]
  },
  {
    "id": "lazio",
    "code": 8543,
    "name": "Lazio",
    "ground": "Stadio Olimpico",
    "accent": "#9ed9f7",
    "secondary": "#f0d36b",
    "kit": "#7cc0e8",
    "kitDeep": "#2e7bab",
    "crest": "team-assets/8543.png",
    "league": "serie-a",
    "photo": "team-assets/8543.webp",
    "credit": {
      "author": "filip bossuyt",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:2024_European_Athletics_Championships_%E2%80%93_Stadio_Olimpico.jpg"
    }
  },
  {
    "id": "lecce",
    "code": 9888,
    "name": "Lecce",
    "ground": "Via del Mare",
    "accent": "#ffd84a",
    "secondary": "#d3202c",
    "kit": "#d51f2b",
    "kitDeep": "#7c1017",
    "crest": "team-assets/9888.png",
    "league": "serie-a",
    "photo": "team-assets/9888.webp",
    "credit": {
      "author": "ParisTaras",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stadio_Via_del_Mare_-_Lecce.jpg"
    }
  },
  {
    "id": "milan",
    "code": 8564,
    "name": "Milan",
    "ground": "San Siro",
    "accent": "#ff6259",
    "secondary": "#1a1718",
    "kit": "#c9101e",
    "kitDeep": "#190a0c",
    "crest": "team-assets/8564.png",
    "league": "serie-a",
    "photo": "team-assets/8564.webp",
    "credit": {
      "author": "Zakarie Faibis",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:San_Siro_Stadium_10.jpg"
    },
    "press": [
      "AC Milan"
    ]
  },
  {
    "id": "monza",
    "code": 6504,
    "name": "Monza",
    "ground": "U-Power Stadium",
    "accent": "#ff6876",
    "secondary": "#f4f4f4",
    "kit": "#dc0f2e",
    "kitDeep": "#7d091b",
    "crest": "team-assets/6504.png",
    "league": "serie-a",
    "photo": "team-assets/6504.webp",
    "credit": {
      "author": "Simonemb",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Tribuna_nuova_monza.jpg"
    }
  },
  {
    "id": "napoli",
    "code": 9875,
    "name": "Napoli",
    "ground": "Stadio Diego Armando Maradona",
    "accent": "#62c6ff",
    "secondary": "#f3f8fb",
    "kit": "#0f8fd6",
    "kitDeep": "#08527e",
    "crest": "team-assets/9875.png",
    "league": "serie-a",
    "photo": "team-assets/9875.webp",
    "credit": {
      "author": "Joris",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stadio_Diego_Armando_Maradona_(3).jpg"
    }
  },
  {
    "id": "parma",
    "code": 10167,
    "name": "Parma",
    "ground": "Stadio Ennio Tardini",
    "accent": "#ffd95a",
    "secondary": "#2a4fa1",
    "kit": "#22449a",
    "kitDeep": "#10245a",
    "crest": "team-assets/10167.png",
    "league": "serie-a",
    "photo": "team-assets/10167.webp",
    "credit": {
      "author": "Fra Casa",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:Parma-Lazio_1_dicembre_2024.jpg"
    }
  },
  {
    "id": "roma",
    "code": 8686,
    "name": "Roma",
    "ground": "Stadio Olimpico",
    "accent": "#ffb84a",
    "secondary": "#8e1f2f",
    "kit": "#8e1f2f",
    "kitDeep": "#4f0d18",
    "crest": "team-assets/8686.png",
    "league": "serie-a",
    "photo": "team-assets/8686.webp",
    "credit": {
      "author": "DoubleJack92",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Panoramica_dello_Stadio_Olimpico_(Roma).jpg"
    }
  },
  {
    "id": "sassuolo",
    "code": 7943,
    "name": "Sassuolo",
    "ground": "Mapei Stadium",
    "accent": "#46d685",
    "secondary": "#15181a",
    "kit": "#0d9048",
    "kitDeep": "#0b1a12",
    "crest": "team-assets/7943.png",
    "league": "serie-a",
    "photo": "team-assets/7943.webp",
    "credit": {
      "author": "Paskwiki",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Sassuolo-Napoli_2014-2015.JPG"
    }
  },
  {
    "id": "torino",
    "code": 9804,
    "name": "Torino",
    "ground": "Stadio Olimpico Grande Torino",
    "accent": "#ff8c82",
    "secondary": "#f0e6d8",
    "kit": "#8a2432",
    "kitDeep": "#470f19",
    "crest": "team-assets/9804.png",
    "league": "serie-a",
    "photo": "team-assets/9804.webp",
    "credit": {
      "author": "Asgaw, cropped by Blackcat",
      "license": "CC BY 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stadio_Olimpico_Torino_2017_cropped.jpg"
    }
  },
  {
    "id": "udinese",
    "code": 8600,
    "name": "Udinese",
    "ground": "Bluenergy Stadium",
    "accent": "#dfe5ea",
    "secondary": "#1a1b1e",
    "kit": "#3b3f46",
    "kitDeep": "#101215",
    "crest": "team-assets/8600.png",
    "league": "serie-a",
    "photo": "team-assets/8600.webp",
    "credit": {
      "author": "Matteo.favi",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:DaciArena.jpg"
    }
  },
  {
    "id": "venezia",
    "code": 7881,
    "name": "Venezia",
    "ground": "Stadio Pier Luigi Penzo",
    "accent": "#ff9a4d",
    "secondary": "#1c6b43",
    "kit": "#12623b",
    "kitDeep": "#0c2a1b",
    "crest": "team-assets/7881.png",
    "league": "serie-a",
    "photo": "team-assets/7881.webp",
    "credit": {
      "author": "kallerna",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Venezia_-_Empoli_Serie_A_04012025_Stadio_Pier_Luigi_Penzo_17.jpg"
    }
  },
  {
    "id": "angers",
    "code": 8121,
    "name": "Angers",
    "ground": "Stade Raymond Kopa",
    "accent": "#e7dcc0",
    "secondary": "#222326",
    "kit": "#33363b",
    "kitDeep": "#0c0d0f",
    "crest": "team-assets/8121.png",
    "league": "ligue-1",
    "photo": "team-assets/8121.webp",
    "credit": {
      "author": "M. Mouchoir",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:SCOHAC.JPG"
    }
  },
  {
    "id": "auxerre",
    "code": 8583,
    "name": "Auxerre",
    "ground": "Stade de l’Abbé-Deschamps",
    "accent": "#7db4ff",
    "secondary": "#f4f6f8",
    "kit": "#1c63b4",
    "kitDeep": "#0b3566",
    "crest": "team-assets/8583.png",
    "league": "ligue-1",
    "photo": "team-assets/8583.webp",
    "credit": {
      "author": "Zakarie Faibis",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_de_l'Abb%C3%A9_Deschamps.jpg"
    }
  },
  {
    "id": "brest",
    "code": 8521,
    "name": "Brest",
    "ground": "Stade Francis-Le Blé",
    "accent": "#ff686b",
    "secondary": "#f5f1ec",
    "kit": "#dd1620",
    "kitDeep": "#7b0b11",
    "crest": "team-assets/8521.png",
    "league": "ligue-1",
    "photo": "team-assets/8521.webp",
    "credit": {
      "author": "El Funcionario",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_Francis-Le_Bl%C3%A9.JPG"
    }
  },
  {
    "id": "le-havre",
    "code": 9746,
    "name": "Le Havre",
    "ground": "Stade Océane",
    "accent": "#8fd0f5",
    "secondary": "#17365e",
    "kit": "#63b1e2",
    "kitDeep": "#14365f",
    "crest": "team-assets/9746.png",
    "league": "ligue-1",
    "photo": "team-assets/9746.webp",
    "credit": {
      "author": "AxelCFC",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Br%C3%A9sil_Ghana_au_Havre.jpg"
    }
  },
  {
    "id": "le-mans",
    "code": 8682,
    "name": "Le Mans",
    "ground": "Stade Marie-Marvingt",
    "accent": "#ff7070",
    "secondary": "#f7cf45",
    "kit": "#cf1a1f",
    "kitDeep": "#6f0b0f",
    "crest": "team-assets/8682.png",
    "league": "ligue-1",
    "photo": "team-assets/8682.webp",
    "credit": {
      "author": "Broken72",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Le_mans_fc_laval.jpg"
    }
  },
  {
    "id": "lens",
    "code": 8588,
    "name": "Lens",
    "ground": "Stade Bollaert-Delelis",
    "accent": "#ffd93d",
    "secondary": "#d9202b",
    "kit": "#e2202c",
    "kitDeep": "#8a0f17",
    "crest": "team-assets/8588.png",
    "league": "ligue-1",
    "photo": "team-assets/8588.webp",
    "credit": {
      "author": "Giåm",
      "license": "CC BY 2.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
      "source": "https://commons.wikimedia.org/wiki/File:Tribune_Marek.jpg"
    }
  },
  {
    "id": "lille",
    "code": 8639,
    "name": "Lille",
    "ground": "Decathlon Arena",
    "accent": "#ff6f68",
    "secondary": "#1f2d5c",
    "kit": "#df1b22",
    "kitDeep": "#1b2548",
    "crest": "team-assets/8639.png",
    "league": "ligue-1",
    "photo": "team-assets/8639.webp",
    "credit": {
      "author": "Liondartois",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Lille_vs_PSG_2019_-_Stade_Pierre_Mauroy.jpg"
    }
  },
  {
    "id": "lorient",
    "code": 8689,
    "name": "Lorient",
    "ground": "Stade du Moustoir",
    "accent": "#ff9457",
    "secondary": "#1c1b1c",
    "kit": "#f1662a",
    "kitDeep": "#8f3510",
    "crest": "team-assets/8689.png",
    "league": "ligue-1",
    "photo": "team-assets/8689.webp",
    "credit": {
      "author": "NORMOTE",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_du_Moustoir.jpg"
    }
  },
  {
    "id": "lyon",
    "code": 9748,
    "name": "Lyon",
    "ground": "Groupama Stadium",
    "accent": "#8aa9ff",
    "secondary": "#e3344a",
    "kit": "#1b449c",
    "kitDeep": "#a41527",
    "crest": "team-assets/9748.png",
    "league": "ligue-1",
    "also": "Olympique Lyonnais",
    "photo": "team-assets/9748.webp",
    "credit": {
      "author": "Alexis Klein",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Int%C3%A9rieur_POL.JPG"
    },
    "press": [
      "Olympique Lyonnais"
    ]
  },
  {
    "id": "marseille",
    "code": 8592,
    "name": "Marseille",
    "ground": "Stade Vélodrome",
    "accent": "#7fd4f7",
    "secondary": "#f3f8fb",
    "kit": "#2faee0",
    "kitDeep": "#0f6a94",
    "crest": "team-assets/8592.png",
    "league": "ligue-1",
    "also": "Olympique",
    "photo": "team-assets/8592.webp",
    "credit": {
      "author": "Hombrey",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_V%C3%A9lodrome_(20150405).jpg"
    },
    "press": [
      "Olympique de Marseille",
      "Olympique Marseille"
    ]
  },
  {
    "id": "monaco",
    "code": 9829,
    "name": "Monaco",
    "ground": "Stade Louis II",
    "accent": "#ff6872",
    "secondary": "#f6f2ee",
    "kit": "#d8121f",
    "kitDeep": "#7d0a13",
    "crest": "team-assets/9829.png",
    "league": "ligue-1",
    "photo": "team-assets/9829.webp",
    "credit": {
      "author": "Ing-renault06",
      "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      "source": "https://commons.wikimedia.org/wiki/File:StadeLouisII-MonacoNice.jpg"
    }
  },
  {
    "id": "nice",
    "code": 9831,
    "name": "Nice",
    "ground": "Allianz Riviera",
    "accent": "#ff7168",
    "secondary": "#1a1718",
    "kit": "#c8141f",
    "kitDeep": "#160a0b",
    "crest": "team-assets/9831.png",
    "league": "ligue-1",
    "photo": "team-assets/9831.webp",
    "credit": {
      "author": "Mirasol",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Allianzcoupdenvoi.jpg"
    }
  },
  {
    "id": "paris-fc",
    "code": 6379,
    "name": "Paris FC",
    "ground": "Stade Jean-Bouin",
    "accent": "#8db2ff",
    "secondary": "#8fd2f0",
    "kit": "#17336f",
    "kitDeep": "#0a1838",
    "crest": "team-assets/6379.png",
    "league": "ligue-1",
    "photo": "team-assets/6379.webp",
    "credit": {
      "author": "Mickael Denet",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Abords_du_Stade_Jean-Bouin_avant_les_finales_de_la_Coupe_du_Monde_2014.jpg"
    }
  },
  {
    "id": "paris-saint-germain",
    "code": 9847,
    "name": "Paris Saint-Germain",
    "ground": "Parc des Princes",
    "accent": "#ff667a",
    "secondary": "#12305f",
    "kit": "#12356b",
    "kitDeep": "#071a38",
    "crest": "team-assets/9847.png",
    "league": "ligue-1",
    "also": "PSG",
    "photo": "team-assets/9847.webp",
    "credit": {
      "author": "Zakarie Faibis",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Parc_des_Princes_depuis_le_parcage_visiteurs_06.jpg"
    },
    "press": [
      "PSG",
      "Paris St-Germain",
      "Paris SG"
    ]
  },
  {
    "id": "rennes",
    "code": 9851,
    "name": "Rennes",
    "ground": "Roazhon Park",
    "accent": "#ff6a68",
    "secondary": "#171616",
    "kit": "#d9151c",
    "kitDeep": "#170909",
    "crest": "team-assets/9851.png",
    "league": "ligue-1",
    "photo": "team-assets/9851.webp",
    "credit": {
      "author": "S. Plaine",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_RDL_Trib_VdRennes.JPG"
    }
  },
  {
    "id": "strasbourg",
    "code": 9848,
    "name": "Strasbourg",
    "ground": "Stade de la Meinau",
    "accent": "#6fb6ff",
    "secondary": "#f3f7fb",
    "kit": "#0f6fc6",
    "kitDeep": "#083d70",
    "crest": "team-assets/9848.png",
    "league": "ligue-1",
    "photo": "team-assets/9848.webp",
    "credit": {
      "author": "Gzen92",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_de_la_Meinau_-_Vue_g%C3%A9n%C3%A9rale_du_stade.jpg"
    }
  },
  {
    "id": "toulouse",
    "code": 9941,
    "name": "Toulouse",
    "ground": "Stadium de Toulouse",
    "accent": "#bb9cff",
    "secondary": "#f3f0f8",
    "kit": "#5d3a8e",
    "kitDeep": "#2f1b4c",
    "crest": "team-assets/9941.png",
    "league": "ligue-1",
    "photo": "team-assets/9941.webp",
    "credit": {
      "author": "Fantafluflu",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stadium_TFC_LOSC_mai2013.JPG"
    }
  },
  {
    "id": "troyes",
    "code": 10242,
    "name": "Troyes",
    "ground": "Stade de l’Aube",
    "accent": "#76a8ff",
    "secondary": "#f3f6fb",
    "kit": "#144fa8",
    "kitDeep": "#0a2b5e",
    "crest": "team-assets/10242.png",
    "league": "ligue-1",
    "photo": "team-assets/10242.webp",
    "credit": {
      "author": "User:GodOfKittens",
      "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
      "source": "https://commons.wikimedia.org/wiki/File:Stade_de_L'Aube.jpeg"
    }
  }
];
