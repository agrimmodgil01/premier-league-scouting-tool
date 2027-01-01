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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    }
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
    "crest": "manchester-united-crest.png",
    "photo": "old-trafford-panorama.jpg",
    "splash": "old-trafford-stands.jpg"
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
    }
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
    }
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
    }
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
    }
  }
];
