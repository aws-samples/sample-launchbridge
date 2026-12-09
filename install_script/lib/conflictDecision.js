// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * Conflict Decision Module
 *
 * Decides what the installer does when a selected skill's target directory
 * already exists. A directory LaunchBridge installed before (it is in the
 * previous manifest) may be replaced without asking. Any other directory with
 * that name belongs to someone else, so it is never replaced without a person
 * saying so: an unattended (--yes) run skips it, and an interactive run asks
 * until the person answers "Overwrite all remaining", which covers every
 * remaining conflict in every agent's skills folder.
 */

/**
 * @param {{
 *   overwriteAll: boolean,
 *   overwriteAllChosen?: boolean,
 *   yes?: boolean,
 *   previouslyInstalled: boolean,
 * }} options `overwriteAll` may be implied by the run (--yes, a method
 *   change); `overwriteAllChosen` is set only when the person picked
 *   "Overwrite all remaining" at a conflict prompt.
 * @returns {'overwrite' | 'skip' | 'prompt'}
 */
export function decideExistingSkillPath({
    overwriteAll,
    overwriteAllChosen = false,
    yes = false,
    previouslyInstalled,
}) {
    if (previouslyInstalled) {
        return overwriteAll || overwriteAllChosen ? 'overwrite' : 'prompt';
    }
    if (yes) return 'skip';
    return overwriteAllChosen ? 'overwrite' : 'prompt';
}
