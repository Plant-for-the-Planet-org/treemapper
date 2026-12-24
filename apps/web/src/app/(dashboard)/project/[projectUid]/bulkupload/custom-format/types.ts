export interface Species {
    name: string;
    count: number;
    /** The text of a cell that is not a whole number. The count is 0 until someone corrects it. */
    unreadable?: string;
}

export interface ValidationResult {
    isValid: boolean;
    errors: string[];
    needsGeoJSON: boolean;
}

export interface Intervention {
    /** Also the id the server saves the record under, so sending it twice is safe. */
    id: string;
    beneficiary: string;
    plantDate: string;
    species: Species[];
    geojson: any | null;
    geojsonFileName: string | null;
    isEdited: boolean;
    validation: ValidationResult;
    /** Why the last upload did not save this record. */
    uploadError?: string;
}

export interface UploadProgress {
    current: number;
    total: number;
}

export interface UploadRecord {
    intervention: Intervention;
    payload?: any;
    response?: any;
    error?: string;
}

export interface UploadResult {
    totalProcessed: number;
    successCount: number;
    errorCount: number;
    successRecords: UploadRecord[];
    errorRecords: UploadRecord[];
}
