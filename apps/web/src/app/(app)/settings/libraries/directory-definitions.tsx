"use client";

import type { MessageKey } from "@/lib/i18n";

export interface DirectoryEntry {
  id: number;
  name: string;
  usage: number;
}

type CopyKey =
  | "list"
  | "search"
  | "add"
  | "added"
  | "saveTitle"
  | "couldNotSave"
  | "empty"
  | "deleteTitle"
  | "deleted"
  | "deletedTitle"
  | "couldNotDelete"
  | "mergeTitle"
  | "merged"
  | "couldNotMerge";

export interface DirectoryDefinition {
  collection: "universities" | "degrees";
  path: string;
  copy: Record<CopyKey, MessageKey>;
  namePlaceholder?: MessageKey;
  inUse?: { reason: string; message: MessageKey };
}

export const UNIVERSITIES: DirectoryDefinition = {
  collection: "universities",
  path: "/api/universities",
  namePlaceholder: "universityNamePlaceholder",
  inUse: { reason: "university_in_use", message: "universityInUse" },
  copy: {
    list: "universitiesTab",
    search: "searchUniversitiesPlaceholder",
    add: "addUniversity",
    added: "universityAdded",
    saveTitle: "toastSaveUniversity",
    couldNotSave: "couldNotSaveUniversity",
    empty: "noUniversitiesYetTitle",
    deleteTitle: "deleteUniversityTitle",
    deleted: "universityDeleted",
    deletedTitle: "deleteUniversityTitle",
    couldNotDelete: "couldNotDeleteUniversity",
    mergeTitle: "mergeUniversitiesTitle",
    merged: "universitiesMerged",
    couldNotMerge: "couldNotMergeUniversities",
  },
};

export const DEGREES: DirectoryDefinition = {
  collection: "degrees",
  path: "/api/degrees",
  copy: {
    list: "degreesTab",
    search: "searchDegreesPlaceholder",
    add: "addDegree",
    added: "degreeSaved",
    saveTitle: "toastSaveDegree",
    couldNotSave: "couldNotSaveDegree",
    empty: "noDegreesYetTitle",
    deleteTitle: "deleteDegreeTitle",
    deleted: "degreeDeleted",
    deletedTitle: "toastDeleteDegree",
    couldNotDelete: "couldNotDeleteDegree",
    mergeTitle: "mergeDegreesTitle",
    merged: "degreesMerged",
    couldNotMerge: "couldNotMergeDegrees",
  },
};
