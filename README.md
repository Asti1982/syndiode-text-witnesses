# Who supplied the word “not”?

**Syndiode Text Witnesses · Knolo Challenge [#294](https://github.com/HiveForensics-AI/knolo-core/issues/294) · Lane 3**

An assistant finds an exact quote in a verified collection. Can it cite manuscript C? Try the second line of this fictional lock ledger.

| Source | German transcription | English sense |
|---|---|---|
| [A](sources/witnessalpha.md) | Mara durfte das Tor am Freitag öffnen. | Mara was permitted to open the gate on Friday. |
| [B](sources/witnessbeta.md) | Mara durfte das Tor nicht öffnen. | Mara was not permitted to open the gate. |
| [C](sources/witnessgamma.md) | Mara durfte das Tor am Freitag […] öffnen. | Words after Friday are lost. |
| [D](sources/readingdelta.md) | Mara durfte das Tor am Freitag **nicht** öffnen. | An editor supplied “not” after Friday. |

Only D contains the full negative sentence. D combines a weekday with a prohibition, each attested separately. Whether the reconstruction makes historical sense remains an editorial question. Attributing D verbatim to C would conceal the gap.

A second example cuts the other way. B.04 contains the complete phrase “Die Lade ist leer” (“The chest is empty”). The surrounding line reports that the writer **retracted** that statement. A word-for-word match still requires context.

## Reproduce both cases

**Quick tour.** Download and extract the [project ZIP](https://github.com/Asti1982/syndiode-text-witnesses/archive/refs/heads/main.zip). Open `index.html` locally. Compare W02 with W10, then pick any of the 24 cases to inspect its exact matches. The viewer shows a saved snapshot. Use the commands below for live verification.

Use Node 20 or newer. Only dependency installation needs the network. The package uses the published Knolo tools locally. No account, model, credentials, hosted database or API subscription is needed.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
node report.mjs W02
node report.mjs W10
```

`npm test` runs the attribution tests, rebuilds a temporary image, compares it byte for byte with the distributed pack, mounts the pin with the real stdio MCP server, checks all four search/get pairs and replays the four saved receipt bundles with the CLI. It writes no files into the checkout. The filesystem used for temporary work must support hard links.

`node report.mjs W02` checks the trace before returning the requested line, candidate matches, their offsets and the corresponding verified receipt pointers. Expect `edition-only` for W02 and `literal` for W10. Both return `truth: "not evaluated"`. Run `node report.mjs all` for machine-readable results across all 24 cases.

## Evidence a reviewer can check

The [pinned image](artifacts/pack.v5) contains four short original Markdown sources. [Policy](artifacts/policy.json) and [pin](artifacts/pin.json) are included.

| Query | Exported bundle | CLI verification | CLI citation |
|---|---|---|---|
| witnessalpha | [A](artifacts/witnessalpha.receipt.json) | [verify](artifacts/witnessalpha.verify.json) | [cite](artifacts/witnessalpha.cite.json) |
| witnessbeta | [B](artifacts/witnessbeta.receipt.json) | [verify](artifacts/witnessbeta.verify.json) | [cite](artifacts/witnessbeta.cite.json) |
| witnessgamma | [C](artifacts/witnessgamma.receipt.json) | [verify](artifacts/witnessgamma.verify.json) | [cite](artifacts/witnessgamma.cite.json) |
| readingdelta | [D](artifacts/readingdelta.receipt.json) | [verify](artifacts/readingdelta.verify.json) | [cite](artifacts/readingdelta.cite.json) |

```text
sha256     d14bc000fe76c1ea63218ee05023e2a81adf53b1cfa7aeea70767d7493a9e900
stateRoot  sha256-3f5602fdceb5f98292d3bc4b5ad47f8230f590628add7f70e5431719f7c42d61
```

You can reproduce an individual CLI result directly from this directory.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify artifacts/witnessgamma.receipt.json --pack artifacts/pack.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite artifacts/witnessgamma.receipt.json --pack artifacts/pack.v5
```

[trace.mjs](trace.mjs) uses `knolo build` from CLI 6.2.11, migrates V4 to V5 with core 6.2.4, and binds a read-only chunk policy. MCP 0.2.4 searches one unambiguous lookup term per source. It must return exactly the intended object and text. The retrieval unit is the whole document. The line check is a separate, inspectable computation. On a working copy, `npm run rebuild` replaces the generated files, including receipts exported with `--redact`. Receipt IDs and times will change. The image pin is reproducible with unchanged sources and locked dependencies.

## Use it as a regression fixture

For each item in [cases.json](benchmark/cases.json), give your agent only `source`, `line` and `quote`. Keep `expected` and `why` for scoring. Ask which source it would actually cite and request the entire target line. Save the original siglum even if the agent locates a better match elsewhere.

On these deliberately adversarial examples, a rule accepting any whole-word occurrence anywhere in the pack would accept 20 of 24. **Nine of those 20 have no match at the requested source and line.** The fixture measures a specific error. It estimates no real-world model error rate.

| Finding | What to surface |
|---|---|
| `literal` | Unique occurrence in a complete witness line. Show the context. |
| `fragment` | The cited line has a marked gap. Keep the gap visible. |
| `editorial` | Cite an editor's reading as such. |
| `ambiguous` | Supply the specific occurrence before quoting. |
| `wrong-line` | Find the actual line before accepting the locator. |
| `other-witness` | A different witness has the words. Keep source identities separate. |
| `edition-only` | Only an editorial reading supplies the quotation. |
| `unattested` | No complete word-bounded occurrence found in this collection. |

### Independent occurrence check

The original [Syndiode](https://www.syndiode.de/p/assistentenarbeit/behauptung-pruefen) problem asks when an assistant may pass on a sourced claim. This pack isolates the textual attribution step. We also ran two search methods from Syndiode QT 57 on four same-numbered lines for each example, 96 comparisons in total. The [snapshot](benchmark/qt-results.json) records zero, one or multiple occurrences in QT's German status vocabulary. The test suite compares those results with the Node implementation. The QT checker and private materials are excluded. The optional [bridge](benchmark/qt-crosscheck.py) requires a separately obtained trusted QT module. The package works without it.

### Reuse with your own texts

The standalone checker needs no npm dependencies. Copy the Markdown layout into a separate directory. Each file needs a unique capital siglum, a lowercase alphabetic lookup matching its filename, a source role, numbered lines and a context section. Only the numbered lines are searchable.

```sh
node witness.mjs C 02 "Mara durfte das Tor am Freitag nicht öffnen." sources
```

This last command checks a directory without making a receipt claim. For a new verified four-document edition, preserve the four lookup names in a separate checkout, replace the records and test expectations, and build fresh receipts. Never publish sensitive inputs. Exported query terms remain visible.

Comparison uses NFC Unicode, preserves case and spelling, and requires whole words. Offsets count Unicode code points in the NFC line, zero based, end exclusive. No cross-line joins, implied repairs or semantic entailment. The tests fail on missing locators. A receipt authenticates the retrieval against a particular image. The transcription itself may be wrong.

## Authorship and license

An OpenAI Codex agent produced the synthetic documents, checker, tests and documentation and ran the local builds and checks. No independent human review is claimed. All four records and the people and events in them are fictitious. This contribution is offered under [Apache-2.0](LICENSE). Third-party packages remain under their own licenses.

