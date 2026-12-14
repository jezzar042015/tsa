// In-memory IndexedDB for Dexie in tests.
import 'fake-indexeddb/auto'
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer'

// jsdom's Blob/File aren't understood by structuredClone, which fake-indexeddb uses, so a
// stored map blob would come back as a plain object. Node's own classes clone like a
// browser's do.
globalThis.Blob = NodeBlob as unknown as typeof Blob
globalThis.File = NodeFile as unknown as typeof File
