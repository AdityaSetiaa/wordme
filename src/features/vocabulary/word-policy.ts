import { providerEnabled, vocabularyDefaults } from "../../lib/environment";
import type { SourceRef, Word } from "./catalog";

export function wordOutput<T extends Word>(word: T): T {
  const policy = vocabularyDefaults();
  const available = (source?: SourceRef) => !source || (source.provider === "commons"
    ? providerEnabled("wiktionary") : providerEnabled(source.provider));
  const examples = word.examples?.filter(({ source }) => available(source)).slice(0, policy.examples);
  const example = examples?.length ? examples[0].text : word.examples?.length ? undefined : word.example;
  const ai = word.enrichment;
  return {
    ...word,
    example, examples,
    pronunciation: policy.pronunciation ? word.pronunciation : undefined,
    pronunciationSource: policy.pronunciation ? word.pronunciationSource : undefined,
    audioUrl: policy.pronunciation && available(word.audioSource) ? word.audioUrl : undefined,
    audioSource: policy.pronunciation && available(word.audioSource) ? word.audioSource : undefined,
    etymology: policy.etymology ? word.etymology : undefined,
    etymologySource: policy.etymology ? word.etymologySource : undefined,
    synonyms: policy.synonyms ? word.synonyms : [],
    antonyms: policy.antonyms ? word.antonyms : [],
    relatedWords: policy.related ? word.relatedWords : undefined,
    wordAssociations: policy.related ? word.wordAssociations : undefined,
    associationSource: policy.related ? word.associationSource : undefined,
    enrichment: ai ? { ...ai,
      explanation: policy.simplified ? ai.explanation : undefined,
      usage: policy.context ? ai.usage : undefined,
      connotation: policy.connotation ? ai.connotation : undefined,
      example: policy.aiExamples && !example ? ai.example : undefined,
      nuances: policy.synonyms ? ai.nuances : {},
    } : undefined,
  };
}
