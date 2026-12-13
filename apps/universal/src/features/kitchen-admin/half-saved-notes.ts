/**
 * What a create could not finish, carried from the new form to the saved page it opens (New
 * ingredient boards, 2026-12-06): the record is saved, but its photo, allergens or a barcode were
 * refused. The saved page shows it as a strip until it is dealt with — not a toast, which would go
 * before anyone read it. Held in memory: a refresh starts clean, as the strip is about this visit.
 */
export interface HalfSavedNote {
    readonly name: string;
    /** One phrase per part that was not saved ("the photo (7.2 MB, limit 5 MB)"). */
    readonly parts: readonly string[];
    readonly photo: boolean;
    readonly allergens: boolean;
    readonly barcodes: boolean;
}

const notes = new Map<string, HalfSavedNote>();

export const halfSavedNotes = {
    write(recordId: string, note: HalfSavedNote): void {
        notes.set(recordId, note);
    },
    read(recordId: string): HalfSavedNote | null {
        return notes.get(recordId) ?? null;
    },
    clear(recordId: string): void {
        notes.delete(recordId);
    },
};
