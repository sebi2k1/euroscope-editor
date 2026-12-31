import type { LatLon } from '../geo/coords.ts';

/** An airport that new traffic flies to or comes from. */
export interface Airport extends LatLon {
  code: string;
  city: string;
}

/** Places from https://ourairports.com/data, which is in the public domain, to about half a mile. */
const AIRPORTS = `
BIKF 63.99 -22.61 Keflavik
BKPR 42.57 21.04 Pristina
CYUL 45.47 -73.74 Montreal
CYVR 49.19 -123.18 Vancouver
CYYZ 43.68 -79.63 Toronto
DTMB 35.76 10.75 Monastir
DTTA 36.85 10.23 Tunis
DTTJ 33.88 10.78 Djerba
EBBR 50.9 4.48 Brussels
EDDB 52.36 13.5 Berlin
EDDC 51.13 13.77 Dresden
EDDF 50.03 8.56 Frankfurt
EDDG 52.13 7.69 Münster
EDDH 53.63 9.99 Hamburg
EDDK 50.87 7.14 Cologne
EDDL 51.29 6.77 Düsseldorf
EDDM 48.35 11.79 Munich
EDDN 49.5 11.08 Nuremberg
EDDP 51.42 12.23 Leipzig
EDDS 48.69 9.22 Stuttgart
EDDV 52.46 9.69 Hannover
EDDW 53.05 8.79 Bremen
EETN 59.41 24.83 Tallinn
EFHK 60.32 24.96 Helsinki
EFIV 68.61 27.41 Ivalo
EFKT 67.7 24.85 Kittilä
EFRO 66.56 25.83 Rovaniemi
EFTU 60.51 22.26 Turku
EGBB 52.45 -1.75 Birmingham
EGCC 53.35 -2.28 Manchester
EGGD 51.38 -2.72 Bristol
EGGW 51.87 -0.37 London Luton
EGKK 51.15 -0.19 London Gatwick
EGLL 51.47 -0.46 London Heathrow
EGMC 51.57 0.69 London Southend
EGNX 52.83 -1.33 East Midlands
EGPH 55.95 -3.37 Edinburgh
EGSS 51.88 0.23 London Stansted
EHAM 52.31 4.76 Amsterdam
EICK 51.84 -8.49 Cork
EIDW 53.43 -6.26 Dublin
EINN 52.7 -8.92 Shannon
EKCH 55.62 12.66 Copenhagen
ELLX 49.63 6.21 Luxembourg
ENBO 67.27 14.37 Bodø
ENBR 60.29 5.22 Bergen
ENEV 68.49 16.68 Harstad
ENGM 60.19 11.1 Oslo
ENTC 69.68 18.92 Tromsø
ENVA 63.46 10.92 Trondheim
EPGD 54.38 18.47 Gdansk
EPKK 50.08 19.78 Krakow
EPKT 50.48 19.08 Katowice
EPRZ 50.11 22.02 Rzeszow
EPWA 52.17 20.97 Warsaw
ESGG 57.66 12.28 Gothenburg
ESSA 59.65 17.93 Stockholm
EVRA 56.92 23.97 Riga
EYVI 54.63 25.29 Vilnius
FACT -33.97 18.6 Cape Town
FAOR -26.14 28.25 Johannesburg
FYWH -22.48 17.47 Windhoek
GCFV 28.45 -13.86 Fuerteventura
GCLA 28.63 -17.76 La Palma
GCLP 27.93 -15.39 Gran Canaria
GCRR 28.95 -13.61 Lanzarote
GCTS 28.04 -16.57 Tenerife South
GMAD 30.32 -9.41 Agadir
GMME 34.05 -6.75 Rabat
GMMN 33.37 -7.59 Casablanca
GMMX 31.6 -8.04 Marrakesh
GVAC 16.74 -22.95 Sal
GVBA 16.14 -22.89 Boa Vista
HECA 30.11 31.4 Cairo
HEGN 27.18 33.8 Hurghada
HEMA 25.56 34.59 Marsa Alam
KATL 33.64 -84.43 Atlanta
KBOS 42.36 -71.01 Boston
KCLT 35.21 -80.94 Charlotte
KCVG 39.05 -84.67 Cincinnati
KDEN 39.86 -104.67 Denver
KDTW 42.21 -83.35 Detroit
KEWR 40.69 -74.17 Newark
KIAD 38.94 -77.46 Washington
KIAH 29.98 -95.34 Houston
KJFK 40.64 -73.78 New York
KLAX 33.94 -118.41 Los Angeles
KMCO 28.43 -81.31 Orlando
KMIA 25.8 -80.29 Miami
KORD 41.98 -87.9 Chicago
KSAN 32.73 -117.19 San Diego
KSEA 47.45 -122.31 Seattle
KSFO 37.62 -122.37 San Francisco
LATI 41.41 19.72 Tirana
LBBG 42.57 27.52 Burgas
LBSF 42.7 23.42 Sofia
LBWN 43.23 27.83 Varna
LCLK 34.88 33.62 Larnaca
LDDU 42.56 18.27 Dubrovnik
LDSP 43.54 16.3 Split
LDZA 45.74 16.07 Zagreb
LDZD 44.1 15.35 Zadar
LEAL 38.28 -0.56 Alicante
LEBB 43.3 -2.91 Bilbao
LEBL 41.3 2.08 Barcelona
LEGE 41.9 2.76 Girona
LEIB 38.87 1.37 Ibiza
LEJR 36.74 -6.06 Jerez
LEMD 40.49 -3.57 Madrid
LEMG 36.68 -4.5 Malaga
LEMH 39.86 4.22 Menorca
LEPA 39.55 2.74 Palma
LEVC 39.49 -0.48 Valencia
LEVT 42.88 -2.72 Vitoria
LEZL 37.42 -5.89 Seville
LFBD 44.83 -0.72 Bordeaux
LFBO 43.63 1.36 Toulouse
LFBZ 43.47 -1.52 Biarritz
LFKB 42.55 9.48 Bastia
LFLL 45.73 5.09 Lyon
LFMD 43.55 6.96 Cannes
LFML 43.44 5.21 Marseille
LFMN 43.66 7.22 Nice
LFPB 48.96 2.44 Paris Le Bourget
LFPG 49.01 2.55 Paris
LFRS 47.15 -1.61 Nantes
LFSB 47.6 7.52 Basel
LFST 48.54 7.63 Strasbourg
LGAV 37.94 23.94 Athens
LGIR 35.34 25.18 Heraklion
LGKF 38.12 20.5 Kefalonia
LGKL 37.07 22.03 Kalamata
LGKO 36.79 27.09 Kos
LGKR 39.6 19.91 Corfu
LGKV 40.91 24.62 Kavala
LGMK 37.44 25.35 Mykonos
LGPZ 38.93 20.77 Preveza
LGRP 36.41 28.09 Rhodes
LGRX 38.15 21.43 Araxos
LGSA 35.53 24.15 Chania
LGSK 39.18 23.5 Skiathos
LGSM 37.69 26.91 Samos
LGSR 36.4 25.48 Santorini
LGTS 40.52 22.97 Thessaloniki
LGZA 37.75 20.88 Zakynthos
LHBP 47.43 19.26 Budapest
LHDC 47.49 21.62 Debrecen
LIBD 41.14 16.76 Bari
LIBR 40.66 17.95 Brindisi
LICA 38.91 16.25 Lamezia
LICC 37.47 15.07 Catania
LICJ 38.18 13.09 Palermo
LIEE 39.25 9.05 Cagliari
LIEO 40.9 9.52 Olbia
LIMC 45.63 8.73 Milan Malpensa
LIMF 45.2 7.65 Turin
LIMJ 44.41 8.84 Genoa
LIML 45.45 9.28 Milan Linate
LIPE 44.54 11.29 Bologna
LIPH 45.65 12.19 Treviso
LIPX 45.39 10.89 Verona
LIPY 43.62 13.36 Ancona
LIPZ 45.51 12.35 Venice
LIRA 41.8 12.6 Rome Ciampino
LIRF 41.8 12.25 Rome
LIRN 40.89 14.29 Naples
LIRP 43.68 10.39 Pisa
LIRQ 43.81 11.2 Florence
LJLJ 46.22 14.46 Ljubljana
LKMT 49.7 18.11 Ostrava
LKPR 50.1 14.26 Prague
LKTB 49.15 16.69 Brno
LLBG 32.01 34.89 Tel Aviv
LMML 35.85 14.49 Malta
LOWG 46.99 15.44 Graz
LOWL 48.24 14.19 Linz
LOWW 48.11 16.57 Vienna
LPFR 37.02 -7.97 Faro
LPMA 32.7 -16.77 Madeira
LPPR 41.25 -8.68 Porto
LPPT 38.78 -9.14 Lisbon
LQMO 43.28 17.85 Mostar
LRBV 45.71 25.52 Brasov
LRCL 46.79 23.69 Cluj
LROD 47.03 21.9 Oradea
LROP 44.57 26.1 Bucharest
LRSB 45.79 24.09 Sibiu
LRTM 46.47 24.41 Targu Mures
LRTR 45.81 21.34 Timisoara
LSGG 46.24 6.11 Geneva
LSZH 47.46 8.55 Zurich
LTAC 40.13 33 Ankara
LTAI 36.9 30.8 Antalya
LTAJ 36.95 37.48 Gaziantep
LTAU 38.77 35.5 Kayseri
LTBJ 38.29 27.16 Izmir
LTBS 36.71 28.79 Dalaman
LTCG 41 39.79 Trabzon
LTDB 36.89 35.07 Adana
LTFD 39.55 27.01 Edremit
LTFE 37.25 27.66 Bodrum
LTFJ 40.9 29.31 Istanbul Sabiha
LTFM 41.27 28.73 Istanbul
LUKK 46.93 28.93 Chisinau
LWSK 41.96 21.62 Skopje
LYBE 44.82 20.31 Belgrade
LZIB 48.17 17.21 Bratislava
MDPC 18.57 -68.36 Punta Cana
MMMX 19.44 -99.07 Mexico City
MMSM 19.74 -99.02 Mexico City
OBBI 26.27 50.64 Bahrain
OEJN 21.68 39.16 Jeddah
OERK 24.96 46.7 Riyadh
OJAI 31.72 35.99 Amman
OKKK 29.22 47.97 Kuwait
OMAA 24.44 54.65 Abu Dhabi
OMDB 25.25 55.37 Dubai
OMSJ 25.33 55.52 Sharjah
OOMS 23.6 58.29 Muscat
OTHH 25.27 51.61 Doha
RCTP 25.08 121.23 Taipei
RJAA 35.77 140.39 Tokyo Narita
RJBB 34.43 135.24 Osaka
RJTT 35.55 139.79 Tokyo Haneda
RKSI 37.47 126.45 Seoul
SBGR -23.43 -46.47 São Paulo
UGTB 41.67 44.95 Tbilisi
UTTT 41.26 69.28 Tashkent
VABB 19.09 72.87 Mumbai
VHHH 22.31 113.91 Hong Kong
VIDP 28.56 77.1 Delhi
VOBL 13.2 77.71 Bengaluru
VTBS 13.68 100.75 Bangkok
VVNB 21.22 105.81 Hanoi
VVTS 10.82 106.65 Ho Chi Minh City
WSSS 1.35 103.99 Singapore
ZBAA 40.08 116.6 Beijing
ZGSZ 22.64 113.8 Shenzhen
ZSPD 31.14 121.81 Shanghai
`;

const byCode = new Map<string, Airport>(
  AIRPORTS.trim().split('\n').map((line) => {
    const [code, lat, lon, ...city] = line.split(' ');
    return [code, { code, lat: Number(lat), lon: Number(lon), city: city.join(' ') }];
  }),
);

export const airportOf = (code: string): Airport | undefined => byCode.get(code);
