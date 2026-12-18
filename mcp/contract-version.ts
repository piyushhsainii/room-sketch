import { z } from 'zod'
import { buildSchema } from './workspace-build'
import { payloadHash } from './payload-hash'

const schemaHash = payloadHash(z.toJSONSchema(buildSchema, { io: 'input' }))

export function contractVersion() {
    return { build_contract: 'workspace-build-v2', schema_hash: schemaHash,
        build_sha: /^[a-f0-9]{7,64}$/i.test(process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_SHA ?? '') ?
            process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_SHA : 'local-unversioned',
        renderer_version: 'physical-walls-v1', reference_verification: 'calibrated_annotations_and_native_capture' }
}
