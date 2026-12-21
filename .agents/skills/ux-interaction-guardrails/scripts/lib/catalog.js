import fs from 'node:fs';

const catalogUrl = new URL('../rules-catalog.json', import.meta.url);
export const CATALOG = JSON.parse(fs.readFileSync(catalogUrl, 'utf8'));

export const SKILL_VERSION = CATALOG.skillVersion;
export const CURRENT_SCHEMA_VERSION = CATALOG.schemaVersion;

export const SETS = {
  uiExts: new Set(CATALOG.uiExtensions),
  ignoreDirs: new Set(CATALOG.ignoreDirs),
  readableTextTags: new Set(CATALOG.tagSets.readableTextTags),
  formControlTags: new Set(CATALOG.tagSets.formControlTags),
  singlelineInputTags: new Set(CATALOG.tagSets.singlelineInputTags),
  textareaTags: new Set(CATALOG.tagSets.textareaTags),
  buttonTags: new Set(CATALOG.tagSets.buttonTags),
  semanticBadgeTags: new Set(CATALOG.tagSets.semanticBadgeTags),
  layoutBoxTags: new Set(CATALOG.tagSets.layoutBoxTags),
  singleCharSeparators: new Set(CATALOG.tagSets.singleCharSeparators),
  layoutTriggerRules: new Set(CATALOG.layoutTriggerRules),
  ignoredEntityProps: new Set(CATALOG.entityAnatomy.ignoredEntityProps),
  ignoredMemberRoots: new Set(CATALOG.entityAnatomy.ignoredMemberRoots)
};

export const PATTERNS = {
  searchOrFilterInputRe: new RegExp(CATALOG.patterns.searchOrFilterInputRegex, 'i'),
  longProseInputRe: new RegExp(CATALOG.patterns.longProseInputRegex, 'i'),
  nonProseInputTypesRe: new RegExp(CATALOG.patterns.nonProseInputTypesRegex, 'i'),
  standardModalVhCapRe: new RegExp(CATALOG.patterns.standardModalVhCapRegex),
  excessModalVhRe: new RegExp(CATALOG.patterns.excessModalVhRegex),
  singleItemEditBranchRe: new RegExp(CATALOG.patterns.singleItemEditBranchRegex),
  singleItemEditFlagRe: new RegExp(CATALOG.patterns.singleItemEditFlagRegex),
  camouflageNeutralBgRe: new RegExp(CATALOG.patterns.camouflageNeutralBgRegex),
  darkVisibleBorderOrRingRe: new RegExp(CATALOG.patterns.darkVisibleBorderOrRingRegex),
  lightVisibleBorderOrRingRe: new RegExp(CATALOG.patterns.lightVisibleBorderOrRingRegex),
  expensiveLoopEffectRe: new RegExp(CATALOG.patterns.expensiveLoopEffectRegex)
};

export const HINTS = CATALOG.hints;
