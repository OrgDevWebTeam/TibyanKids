# Lets quran-muaalem 0.3.0 (written for transformers 4) load on transformers 5: import this before it.
from transformers.models.wav2vec2_bert import modeling_wav2vec2_bert

# transformers 5 removed this constant, which quran-muaalem imports; 2 is its value in transformers 4
modeling_wav2vec2_bert._HIDDEN_STATES_START_POSITION = 2
