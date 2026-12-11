import type {
  AdminVaultItem,
  PublicVaultItem,
  QrErrorCorrectionLevel,
  VaultAuthType,
  VaultColor,
} from '../src/types/vault.ts';

export interface ServerVaultRecord {
  id: string;
  number: string;
  side: 'left' | 'right';
  ownerName: string;
  role: string;
  location: string;
  color: VaultColor;
  questions: string[];
  digitQuestionMap?: [number, number, number, number];
  authType: VaultAuthType;
  pin: string;
  passwordHash: string;
  qrValue: string;
  qrLabel: string;
  qrErrorCorrection: QrErrorCorrectionLevel;
}

export const DEFAULT_SERVER_VAULTS: ServerVaultRecord[] = [
  {
    id: 'kluis-01',
    number: '01',
    side: 'left',
    ownerName: 'Harold',
    role: 'Automonteur',
    location: 'Blauwe lokaal',
    color: 'blauw',
    questions: [
      'Aantal kolombruggen',
      'Aantal afzuigingen',
      'Aantal landkaarten',
      'Aantal kolomboren',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '3321',
    passwordHash: '',
    qrValue: 'Harold_Groenwijk_V2',
    qrLabel: 'Harold · Automonteur',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-02',
    number: '02',
    side: 'left',
    ownerName: 'Albert',
    role: 'Autospuiter',
    location: 'Bij de VR-ruimte',
    color: 'blauw',
    questions: [
      'Aantal hangende tv-schermen',
      'Aantal patchkasten',
      'Hoe oud is Han Gerritse geworden? (antwoord bestaat uit 2 getallen)',
    ],
    digitQuestionMap: [0, 1, 2, 2],
    authType: 'pin',
    pin: '4181',
    passwordHash: '',
    qrValue: 'Albert_Groenwijk_V2',
    qrLabel: 'Albert · Autospuiter',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-03',
    number: '03',
    side: 'left',
    ownerName: 'Elly',
    role: 'Warmtepompen installateur',
    location: 'Gele lokaal',
    color: 'geel',
    questions: [
      'Aantal cv-ketels',
      'Aantal zonnepanelen',
      'Aantal regenpijpen',
      'Aantal buffervaten van de warmtepomp (tip: ze hebben een jas aan)',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '2312',
    passwordHash: '',
    qrValue: 'Elly_Groenwijk_V2',
    qrLabel: 'Elly · Warmtepompen installateur',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-04',
    number: '04',
    side: 'left',
    ownerName: 'Ton',
    role: 'Elektricien',
    location: 'Gele lokaal · Zonnepanelen',
    color: 'geel',
    questions: [
      'Hoeveel zwarte hoofdschakelaars heeft de stoppenkast?',
      'Hoeveel 40A (ampère) groepen zijn er?',
      'Hoeveel 32A (ampère) groepen zijn er?',
      'Hoeveel 25A (ampère) groepen zijn er?',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '1328',
    passwordHash: '',
    qrValue: 'Ton_Groenwijk_V2',
    qrLabel: 'Ton · Elektricien',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-05',
    number: '05',
    side: 'right',
    ownerName: 'Paul',
    role: 'Isolatie-expert',
    location: 'Paarse lokaal',
    color: 'paars',
    questions: [
      'Aantal lasboxen',
      'Aantal kolomboren',
      'Aantal metaalknippers',
      'Aantal aambeelden',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '4232',
    passwordHash: '',
    qrValue: 'Paul_Groenwijk_V2',
    qrLabel: 'Paul · Isolatie-expert',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-06',
    number: '06',
    side: 'right',
    ownerName: 'Danique',
    role: 'Werktuigbouwkundige',
    location: 'HUB-lokaal / bij de ingang',
    color: 'paars',
    questions: [
      'Neem de drie kleinste getallen op de wand links van dit plankje. Zet ze van klein naar groot (antwoord bestaat in totaal uit 4 getallen).',
    ],
    digitQuestionMap: [0, 0, 0, 0],
    authType: 'pin',
    pin: '2210',
    passwordHash: '',
    qrValue: 'Danique_Groenwijk_V2',
    qrLabel: 'Danique · Werktuigbouwkundige',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-07',
    number: '07',
    side: 'right',
    ownerName: 'Annekoos',
    role: 'Architect',
    location: 'Groene lokaal',
    color: 'groen',
    questions: [
      'Aantal hangende stroompunten',
      '1e en 2e getal van het serienummer van de Junior... afkortzaag',
      'Aantal kleurencirkels',
    ],
    digitQuestionMap: [0, 1, 1, 2],
    authType: 'pin',
    pin: '5643',
    passwordHash: '',
    qrValue: 'Annekoos_Groenwijk_V2',
    qrLabel: 'Annekoos · Architect',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-08',
    number: '08',
    side: 'right',
    ownerName: 'Jan',
    role: 'Bouwvakker',
    location: "Logo's bord",
    color: 'groen',
    questions: [
      "Hoeveel logo's kunnen op dit bord? (antwoord bestaat in totaal uit 2 getallen)",
      'Zet dat getal 2x achter elkaar.',
    ],
    digitQuestionMap: [0, 0, 1, 1],
    authType: 'pin',
    pin: '9191',
    passwordHash: '',
    qrValue: 'Jan_Groenwijk_V2',
    qrLabel: 'Jan · Bouwvakker',
    qrErrorCorrection: 'H',
  },
];

export function cloneDefaultVaults(): ServerVaultRecord[] {
  return DEFAULT_SERVER_VAULTS.map((v) => ({
    ...v,
    questions: [...v.questions],
    digitQuestionMap: v.digitQuestionMap
      ? ([...v.digitQuestionMap] as [number, number, number, number])
      : undefined,
  }));
}

/**
 * Strips all private secrets (PIN, password hash, QR payload) before sending to clients.
 */
export function toPublicVault(vault: ServerVaultRecord): PublicVaultItem {
  return {
    id: vault.id,
    number: vault.number,
    side: vault.side,
    ownerName: vault.ownerName,
    role: vault.role,
    location: vault.location,
    color: vault.color,
    questions: [...vault.questions],
    digitQuestionMap: vault.digitQuestionMap
      ? ([...vault.digitQuestionMap] as [number, number, number, number])
      : undefined,
    authType: vault.authType,
    qrErrorCorrection: vault.qrErrorCorrection,
  };
}

/**
 * Serializes vault configuration for authenticated admin management (never exposes passwordHash).
 */
export function toAdminVault(vault: ServerVaultRecord): AdminVaultItem {
  return {
    ...toPublicVault(vault),
    pin: vault.pin,
    hasPassword: Boolean(vault.passwordHash),
    qrValue: vault.qrValue,
    qrLabel: vault.qrLabel,
  };
}
