import { createCustomBulkIntervention } from '@shared-core/fetchApi/api.fetch';
import { convertGeometry } from './geojsonUtils';
import { Intervention, UploadRecord, UploadResult } from '../types';

function isErrorResponse(res: any): boolean {
    return res?.code !== 'success' && (
        res?.code === 'http_error' || res?.code === 'network_error' || res?.code === 'client_fetch_error' || res?.statusCode >= 400
    );
}

function toItem(inv: Intervention) {
    return {
        clientId: inv.id,
        beneficiary: inv.beneficiary,
        plantDate: inv.plantDate,
        species: inv.species.map(s => ({ name: s.name, count: s.count })),
        geometry: convertGeometry(inv.geojson),
    };
}

export async function uploadInterventions(
    interventions: Intervention[],
    token: string,
    projectId: string,
    siteId: string | undefined,
    onProgress: (current: number, total: number) => void,
): Promise<UploadResult> {
    onProgress(0, interventions.length);

    const errorRecords: UploadRecord[] = [];
    const readable: Intervention[] = [];
    const items: ReturnType<typeof toItem>[] = [];
    for (const inv of interventions) {
        try {
            items.push(toItem(inv));
            readable.push(inv);
        } catch (err: any) {
            errorRecords.push({ intervention: inv, error: err?.message ?? 'The location file could not be read' });
        }
    }
    if (items.length > 0) {
        const payload = { siteId: siteId || undefined, interventions: items };
        errorRecords.push(...(await send(readable, payload, token, projectId)));
    }

    onProgress(interventions.length, interventions.length);

    return {
        totalProcessed: interventions.length,
        successCount: interventions.length - errorRecords.length,
        errorCount: errorRecords.length,
        successRecords: [],
        errorRecords,
    };
}

/** Sends the records and returns the ones that were not saved, each with its reason. */
async function send(interventions: Intervention[], payload: any, token: string, projectId: string): Promise<UploadRecord[]> {
    const allFailed = (error: string) => interventions.map(intervention => ({ intervention, error }));

    let response: any;
    try {
        response = await createCustomBulkIntervention(token, payload, projectId);
    } catch (err: any) {
        return allFailed(err?.message ?? 'Request failed');
    }
    if (isErrorResponse(response)) {
        return allFailed(response?.data?.message ?? response?.message ?? 'Upload failed');
    }

    const failed: { uid: string; error: string }[] | undefined = response?.data?.failedInterventionUid;
    if (!failed) return allFailed('The server did not say what was saved. Please try again');
    const reasonById = new Map(failed.map(f => [f.uid, f.error]));
    return interventions
        .filter(inv => reasonById.has(inv.id))
        .map(intervention => ({ intervention, error: reasonById.get(intervention.id) }));
}
