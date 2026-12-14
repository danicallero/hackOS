"use client";

import { DegreePicker } from "@/components/common/degree-picker";
import { UniversityPicker } from "@/components/common/university-picker";
import type { MessageKey } from "@/lib/i18n";

export interface DirectoryEntry {
  id: number;
  name: string;
}

type CopyKey =
  | "search"
  | "add"
  | "added"
  | "saveTitle"
  | "couldNotSave"
  | "empty"
  | "newTitle"
  | "deleteTitle"
  | "deleted"
  | "deletedTitle"
  | "couldNotDelete"
  | "merge"
  | "mergeTitle"
  | "mergeDescription"
  | "toKeep"
  | "chooseToKeep"
  | "chooseDifferent"
  | "merged"
  | "mergedTitle"
  | "couldNotMerge";

export interface DirectoryDefinition {
  /** Both the public list's response field and the cache key segment. */
  collection: "universities" | "degrees";
  path: string;
  pickerId: string;
  Picker: React.ComponentType<{ id: string; value: string; onChange: (value: string) => void }>;
  copy: Record<CopyKey, MessageKey>;
  namePlaceholder?: MessageKey;
  /** The server's refusal to delete an entry people still use. */
  inUse?: { reason: string; message: MessageKey };
}

export const UNIVERSITIES: DirectoryDefinition = {
  collection: "universities",
  path: "/api/universities",
  pickerId: "university-normalization-target",
  Picker: (props) => <UniversityPicker {...props} allowPropose={false} inDialog />,
  namePlaceholder: "universityNamePlaceholder",
  inUse: { reason: "university_in_use", message: "universityInUse" },
  copy: {
    search: "searchUniversitiesPlaceholder",
    add: "addUniversity",
    added: "universityAdded",
    saveTitle: "toastSaveUniversity",
    couldNotSave: "couldNotSaveUniversity",
    empty: "noUniversitiesYetTitle",
    newTitle: "newUniversityTitle",
    deleteTitle: "deleteUniversityTitle",
    deleted: "universityDeleted",
    deletedTitle: "deleteUniversityTitle",
    couldNotDelete: "couldNotDeleteUniversity",
    merge: "normalizeUniversity",
    mergeTitle: "normalizeUniversityTitle",
    mergeDescription: "normalizeUniversityDesc",
    toKeep: "universityToKeep",
    chooseToKeep: "chooseUniversityToKeep",
    chooseDifferent: "chooseDifferentUniversity",
    merged: "universitiesNormalized",
    mergedTitle: "normalizeUniversityTitle",
    couldNotMerge: "couldNotNormalizeUniversities",
  },
};

export const DEGREES: DirectoryDefinition = {
  collection: "degrees",
  path: "/api/degrees",
  pickerId: "degree-normalization-target",
  Picker: (props) => <DegreePicker {...props} inDialog />,
  copy: {
    search: "searchDegreesPlaceholder",
    add: "addDegree",
    added: "degreeSaved",
    saveTitle: "toastSaveDegree",
    couldNotSave: "couldNotSaveDegree",
    empty: "noDegreesYetTitle",
    newTitle: "newDegreeTitle",
    deleteTitle: "deleteDegreeTitle",
    deleted: "degreeDeleted",
    deletedTitle: "toastDeleteDegree",
    couldNotDelete: "couldNotDeleteDegree",
    merge: "normalizeDegree",
    mergeTitle: "normalizeDegreeTitle",
    mergeDescription: "normalizeDegreeDesc",
    toKeep: "degreeToKeep",
    chooseToKeep: "chooseDegreeToKeep",
    chooseDifferent: "chooseDifferentDegree",
    merged: "degreesNormalized",
    mergedTitle: "toastSaveDegree",
    couldNotMerge: "couldNotNormalizeDegrees",
  },
};
