# AAL Diff

`diffDocuments(before, after, { includeLayout? }) → AalDiff` in `@artimus/aal-spec`
(`src/diff.ts`, tests `test/diff.test.ts`) — the §13 version/diff interface.

```ts
{ added: DiffEntityRef[], removed: DiffEntityRef[], changed: DiffEntityChange[], isEmpty }
DiffEntityRef    = { kind: 'document'|'system'|'component'|'connection'|'group'|'scenario', id, name? }
DiffEntityChange = DiffEntityRef & { fieldPaths: { path, before, after }[] }   // undefined = absent
```

- Matched by **id**. Leaf field paths (`config.capacityRps`); arrays compare as one value.
- Component `position` ignored unless `includeLayout: true`.
- Document-level (`aalVersion`, `metadata`) changes use kind `document`, id `$document`.
- `componentChangeSets(diff)` → `{ added, changed }` component-id sets for canvas highlighting.

**In the editor:** Snapshots panel → **Compare** on a snapshot lists added / removed /
changed (before → after) against the current architecture; added components are
ringed green and changed ones amber until the comparison is closed.
Future use: show what an AI proposal or a re-ingest would change before applying it.
