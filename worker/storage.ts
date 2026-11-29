
type StorageOptions = {
  customMetadata?: { sha256?: string }
  httpMetadata?: { contentType?: string }
  onlyIf?: { etagDoesNotMatch?: string }
}

type StorageRecord = {
  content_type: string
  sha256: string | null
}

export function storage(db: D1Database) {
  return {
    async head(key: string) {
      return db.prepare(
        'SELECT * FROM storage_objects WHERE object_key=?'
      ).bind(key).first<StorageRecord>()
    },

    async put(
      key: string,
      value: string | Uint8Array | ArrayBuffer,
      options: StorageOptions = {}
    ) {
      const bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : new Uint8Array(value)

      const contentType =
        options.httpMetadata?.contentType ??
        'application/json'

      const hash =
        options.customMetadata?.sha256 ?? null

      const createOnly =
        options.onlyIf?.etagDoesNotMatch === '*'

      const statements: D1PreparedStatement[] = []

      if (!createOnly) {
        statements.push(
          db.prepare(
            'DELETE FROM storage_chunks WHERE object_key=?'
          ).bind(key),
          db.prepare(
            'DELETE FROM storage_objects WHERE object_key=?'
          ).bind(key)
        )
      }

      statements.push(
        db.prepare(
          `INSERT INTO storage_objects
          (object_key,content_type,sha256)
          VALUES(?,?,?)`
        ).bind(key, contentType, hash)
      )

      const chunkSize = 500000

      for (
        let offset = 0, index = 0;
        offset < bytes.length;
        offset += chunkSize, index++
      ) {
        const chunk = bytes.slice(
          offset,
          offset + chunkSize
        )

        statements.push(
          db.prepare(
            `INSERT INTO storage_chunks
            (object_key,chunk_index,content)
            VALUES(?,?,?)`
          ).bind(key, index, chunk.buffer)
        )
      }

      try {
        await db.batch(statements)
      } catch (error) {
        if (
          createOnly &&
          /UNIQUE constraint failed: storage_objects.object_key/.test(
            String(error)
          )
        ) return null

        throw error
      }

      return { key }
    },

    async get(key: string) {
      const results = await db.batch([
        db.prepare(
          `SELECT content_type,sha256
           FROM storage_objects WHERE object_key=?`
        ).bind(key),

        db.prepare(
          `SELECT content FROM storage_chunks
           WHERE object_key=?
           ORDER BY chunk_index`
        ).bind(key)
      ])

      const record = results[0].results[0] as
        StorageRecord | undefined

      if (!record) return null

      const chunks = results[1].results.map(
        row => new Uint8Array(
          row.content as number[] | ArrayBuffer
        )
      )

      const size = chunks.reduce(
        (total, chunk) => total + chunk.length,
        0
      )

      const bytes = new Uint8Array(size)
      let offset = 0

      for (const chunk of chunks) {
        bytes.set(chunk, offset)
        offset += chunk.length
      }

      return {
        body: bytes.buffer,
        text: async () =>
          new TextDecoder().decode(bytes),

        customMetadata: {
          sha256: record.sha256 ?? undefined
        },

        httpMetadata: {
          contentType: record.content_type
        }
      }
    },

    async delete(key: string) {
      await db.batch([
        db.prepare(
          'DELETE FROM storage_chunks WHERE object_key=?'
        ).bind(key),

        db.prepare(
          'DELETE FROM storage_objects WHERE object_key=?'
        ).bind(key)
      ])
    }
  }
}
