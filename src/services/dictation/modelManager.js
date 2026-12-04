// Dictation reuses the verified download manager that already backs the local
// TTS engines. The manager is manifest-driven: cache name, repository and file
// hashes all come from `modelManifests.js`.

import { TtsModelManager } from 'src/services/tts/modelManager'

export const dictationModelManager = new TtsModelManager()
