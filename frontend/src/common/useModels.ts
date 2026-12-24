import { useMemo } from 'react';
import { api } from '../api/client';
import { PLATE_LABEL, type ModelInfo } from '../api/types';
import { useResource } from './useResource';

// The first /api/models call can take seconds while the server inspects
// model files, so the answer is shared by every form for the session.
let modelsRequest: Promise<ModelInfo[]> | null = null;

function loadModels(): Promise<ModelInfo[]> {
  modelsRequest ??= api.listModels().catch((error: unknown) => {
    modelsRequest = null;
    throw error;
  });
  return modelsRequest;
}

export function useModels() {
  return useResource(loadModels);
}

/** Labels the given models know, or all models when none are given. */
export function useLabelSuggestions(modelNames?: readonly string[]): string[] {
  const { data: models } = useModels();
  return useMemo(() => {
    const chosen = (models ?? []).filter(
      (model) => !modelNames?.length || modelNames.includes(model.name),
    );
    const labels = new Set(chosen.flatMap((model) => model.labels));
    labels.add(PLATE_LABEL);
    return [...labels].sort();
  }, [models, modelNames]);
}
