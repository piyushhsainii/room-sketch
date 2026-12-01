export type RefreshGuard = {base:string|null;dirty:boolean;editingVersion:number;saving:boolean};
// Recheck after download. A keystroke, save, or base change invalidates the download.
export function canApplyCommittedRevision(before:RefreshGuard, now:RefreshGuard, downloaded:string|null, expected:string){
 return !before.dirty && !now.dirty && !before.saving && !now.saving && before.base===now.base &&
  before.editingVersion===now.editingVersion && downloaded===expected && downloaded!==now.base;
}
