# Generate Ten Research Posters

## Objective
Generate one 3:4 technical wall-chart image for each of the ten Poster prompts in the user request, using ten delegated image-generation tasks and preserving each prompt body verbatim.

## Inputs and outputs
- Inputs: Poster 01–10 full prompt code blocks in the current user request.
- Output files: `research/posters/plate-01.png` through `plate-10.png`.
- Tool: built-in image generation; one unique prompt and one output per task.

## Workflow
1. Delegate one complete poster prompt to each of ten subagents; use available agent slots as they open.
2. Collect each generated image and its prompt-to-output mapping.
3. Copy/move each output into the corresponding stable filename under `research/posters/`.
4. Verify all ten files exist and are non-empty; report any generation failure without substituting a different prompt.

## Constraints
- Do not shorten, summarize, or modify the poster prompts.
- Keep generated images as poster artifacts; do not edit research source documents or claim independent verification of the 485-source inventory.
