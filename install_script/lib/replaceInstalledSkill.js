// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import fs from 'fs/promises';
import path from 'path';
import { computeContentHash } from './contentHash.js';

async function statTarget(target) {
    try {
        return await fs.lstat(target);
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

/**
 * Prepare and verify a global skill before replacing the live folder. The
 * temporary directory is on the same filesystem, so both moves are renames.
 * If restoring the old folder fails, keep the backup and report its path.
 *
 * @param {string} target
 * @param {(staged: string) => Promise<void>} prepare
 * @param {{ digest: string } | { linkSource: string }} expected
 */
export async function replaceInstalledSkill(target, prepare, expected) {
    const previous = await statTarget(target);
    const staging = await fs.mkdtemp(
        path.join(path.dirname(target), '.launchbridge-update-')
    );
    const replacement = path.join(staging, 'replacement');
    const backup = path.join(staging, 'previous');
    let keepBackup = false;
    try {
        await prepare(replacement);
        const verified =
            'linkSource' in expected
                ? (await fs.lstat(replacement)).isSymbolicLink() &&
                  (await fs.realpath(replacement)) ===
                      (await fs.realpath(expected.linkSource))
                : (await computeContentHash(replacement)) === expected.digest;
        if (!verified) {
            throw new Error('The staged skill could not be verified.');
        }

        const current = await statTarget(target);
        if (previous?.dev !== current?.dev || previous?.ino !== current?.ino) {
            throw new Error(
                'The installed skill changed while staging its update.'
            );
        }
        if (previous) await fs.rename(target, backup);

        try {
            await fs.rename(replacement, target);
        } catch (error) {
            if (previous) {
                try {
                    await fs.rename(backup, target);
                } catch (restoreError) {
                    keepBackup = true;
                    throw new Error(
                        `${error.message}. Could not restore the previous skill: ${restoreError.message}. The previous skill is at ${backup}.`,
                        { cause: error }
                    );
                }
            }
            throw error;
        }
    } finally {
        if (!keepBackup) {
            await fs
                .rm(staging, { recursive: true, force: true })
                .catch(() => {});
        }
    }
}
