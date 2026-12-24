'use client'

import React, { useState, useEffect, useRef } from 'react'
import { CheckCircle, XCircle, ArrowLeft, RefreshCw, FileText, Mail, ExternalLink } from 'lucide-react'
import ForestBulkLoader from './ForestBulkLoader'
import { createBulkIntervention } from '@shared-core/fetchApi/api.fetch'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { failureReason, track } from '@/lib/analytics/client'
import { ROW_ID, toBulkPayload } from '../utils/bulkRows'

type RowResult = { passed: number; failed: { uid: string; error: string }[]; alreadySaved: number }

const UploadSuccess = ({ validatedData, selectedProject, selectedSite, onBack, onStartOver, accessToken }: any) => {
  const [uploadState, setUploadState] = useState<'uploading' | 'success' | 'partial' | 'error'>('uploading')
  const [errorMessage, setErrorMessage] = useState('')
  const [result, setResult] = useState<RowResult>({ passed: 0, failed: [], alreadySaved: 0 })
  // Guards the automatic start: StrictMode mounts twice in development, and
  // two uploads in flight would race each other.
  const inFlight = useRef(false)
  const started = useRef(false)

  // Rows still to send: everything at first, then only what failed.
  const pendingIds = useRef<Set<string> | null>(null)

  const uploadData = async () => {
    if (inFlight.current) return
    inFlight.current = true
    try {
      setUploadState('uploading')
      const all = validatedData.map((row: any) =>
        toBulkPayload(row, { projectId: selectedProject.id, siteId: selectedSite?.id }))
      const data = pendingIds.current ? all.filter((row: any) => pendingIds.current!.has(row.clientId)) : all
      const response = await createBulkIntervention(accessToken, data, selectedProject.id)
      if (response.statusCode !== 200 && response.statusCode !== 201) {
        // The server's own words (row cap, permissions) beat a generic line.
        throw new Error(response.message || 'Failed to upload data. Please try again.')
      }
      const body = response.data ?? {}
      // Rows an earlier try already saved are not in this list: they are done.
      const failed: { uid: string; error: string }[] = body.failedInterventionUid ?? []
      const savedNow = data.length - failed.length
      const before = pendingIds.current
      setResult((prev) => ({
        passed: (before ? prev.passed : 0) + savedNow,
        failed,
        alreadySaved: (before ? prev.alreadySaved : 0) + (body.alreadySaved ?? 0),
      }))
      pendingIds.current = new Set(failed.map((f) => f.uid))
      setUploadState(failed.length ? 'partial' : 'success')
      track('bulk_upload_step_completed', { step: 'success', flow: 'template', error_count: failed.length })
    } catch (error: any) {
      track('bulk_upload_failed', { step: 'submit', flow: 'template', reason: failureReason(error) })
      setUploadState('error')
      setErrorMessage(error.message || 'An unexpected error occurred during upload.')
    } finally {
      inFlight.current = false
    }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    uploadData()
  }, [])

  // Name a failed row the way the person knows it: the ID or location from
  // their spreadsheet, not our generated uid.
  const rowLabel = (uid: string) => {
    const index = validatedData.findIndex((row: any) => row[ROW_ID] === uid)
    const record = index >= 0 ? validatedData[index] : null
    if (!record) return uid
    return record['ID'] || record['LOCATION NAME'] || `Row ${index + 1}`
  }

  const SummaryRow = ({ label, value, tone = 'muted' }: { label: string; value: string; tone?: 'muted' | 'primary' | 'destructive' }) => (
    <div className="flex justify-between text-sm">
      <span className={
        tone === 'primary' ? 'text-primary/80' : tone === 'destructive' ? 'text-destructive/80' : 'text-muted-foreground'
      }>{label}:</span>
      <span className={
        tone === 'primary' ? 'font-medium text-primary' : tone === 'destructive' ? 'font-medium text-destructive' : 'font-medium text-foreground'
      }>{value}</span>
    </div>
  )

  const alreadySavedNote = result.alreadySaved > 0 && (
    <p className="text-sm text-muted-foreground mb-6">
      {result.alreadySaved} of them were saved by an earlier try and stay as they were then. To change one, edit it on the Intervention page.
    </p>
  )

  const renderUploading = () => (
    <div className="text-center">
      <h2 className="text-lg font-semibold text-foreground mb-2">Uploading your data</h2>
      <p className="text-sm text-muted-foreground mb-6">Please wait while we process your plantation data...</p>
      <ForestBulkLoader />

      <Card className="max-w-md mx-auto mt-6 py-0 gap-0">
        <CardContent className="p-5 space-y-2">
          <SummaryRow label="Project" value={selectedProject.name} />
          {selectedSite && <SummaryRow label="Site" value={selectedSite.name} />}
          <SummaryRow label="Total records" value={String(validatedData.length)} />
        </CardContent>
      </Card>
    </div>
  )

  const renderSuccess = () => (
    <div className="text-center">
      <CheckCircle size={56} className="text-primary mx-auto mb-5" />
      <h2 className="text-xl font-semibold text-foreground mb-2">Upload successful</h2>
      <p className="text-sm text-muted-foreground mb-6">
        Your plantation data has been successfully uploaded to TreeMapper.
      </p>
      {alreadySavedNote}

      <div className="bg-primary/10 border border-primary/20 rounded-lg p-5 max-w-md mx-auto mb-5 space-y-2">
        <SummaryRow label="Project" value={selectedProject.name} tone="primary" />
        {selectedSite && <SummaryRow label="Site" value={selectedSite.name} tone="primary" />}
        <SummaryRow label="Records uploaded" value={String(result.passed || validatedData.length)} tone="primary" />
        <SummaryRow
          label="Upload date"
          value={new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          tone="primary"
        />
      </div>

      <div className="bg-muted/40 border border-border rounded-lg p-5 max-w-lg mx-auto mb-6 text-left">
        <div className="flex items-start gap-3">
          <FileText size={14} className="text-muted-foreground mt-1 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-1">What's next?</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Your uploaded data is now available in the TreeMapper dashboard. View and manage your interventions from the Intervention section.
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => (window.location.href = `/project/${selectedProject?.id}/intervention`)}
              className="px-0 hover:bg-transparent text-primary hover:text-primary/80"
            >
              <ExternalLink size={14} className="mr-1.5" />
              Go to interventions
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <Button onClick={() => (window.location.href = `/project/${selectedProject?.id}/intervention`)}>Go to intervention</Button>
        <Button variant="outline" onClick={() => (window.location.href = '/')}>Home</Button>
      </div>
    </div>
  )

  const renderPartial = () => (
    <div className="text-center">
      <XCircle size={56} className="text-amber-600 mx-auto mb-5" />
      <h2 className="text-xl font-semibold text-foreground mb-2">Some rows were not saved</h2>
      <p className="text-sm text-muted-foreground mb-6">
        {result.passed} of {validatedData.length} rows were saved. The rows below were not. Retry sends only these rows.
      </p>
      {alreadySavedNote}

      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-5 max-w-lg mx-auto mb-6 text-left">
        <h3 className="text-sm font-semibold text-destructive mb-2">Not saved ({result.failed.length})</h3>
        <ul className="space-y-1 max-h-60 overflow-y-auto text-sm">
          {result.failed.map((f) => (
            <li key={f.uid} className="flex justify-between gap-4">
              <span className="font-medium text-foreground">{rowLabel(f.uid)}</span>
              <span className="text-destructive/80 text-right">{f.error}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <Button onClick={uploadData}>
          <RefreshCw size={14} className="mr-1.5" />
          Retry failed rows
        </Button>
        <Button variant="outline" onClick={() => (window.location.href = `/project/${selectedProject?.id}/intervention`)}>
          Go to interventions
        </Button>
      </div>
    </div>
  )

  const renderError = () => (
    <div className="text-center">
      <XCircle size={56} className="text-destructive mx-auto mb-5" />
      <h2 className="text-xl font-semibold text-foreground mb-2">Upload failed</h2>
      <p className="text-sm text-muted-foreground mb-6">
        We encountered an issue while uploading your data. Please try again or contact support.
      </p>

      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-5 max-w-md mx-auto mb-5 text-left">
        <h3 className="text-sm font-semibold text-destructive mb-2">Error details</h3>
        <p className="text-sm text-destructive/80 mb-3">{errorMessage}</p>
        <div className="space-y-1.5">
          <SummaryRow label="Project" value={selectedProject.name} tone="destructive" />
          {selectedSite && <SummaryRow label="Site" value={selectedSite.name} tone="destructive" />}
          <SummaryRow label="Records" value={String(validatedData.length)} tone="destructive" />
        </div>
      </div>

      <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-5 max-w-lg mx-auto mb-6 text-left">
        <div className="flex items-start gap-3">
          <Mail size={14} className="text-amber-600 mt-1 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-1">Need help?</h3>
            <p className="text-sm text-muted-foreground mb-3">
              If the problem persists, please contact our support team with the error details above.
            </p>
            <a
              href="mailto:info@plant-for-the-planet.org"
              className="inline-flex items-center text-sm text-amber-700 dark:text-amber-400 hover:underline font-medium"
            >
              <Mail size={14} className="mr-1.5" />
              info@plant-for-the-planet.org
            </a>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <Button onClick={uploadData}>
          <RefreshCw size={14} className="mr-1.5" />
          Retry upload
        </Button>
        <Button variant="outline" onClick={() => onBack(4)}>
          <ArrowLeft size={14} className="mr-1.5" />
          Go back
        </Button>
      </div>
    </div>
  )

  return (
    <Card className="max-w-4xl mx-auto">
      <CardContent className="p-8 lg:p-12">
        {uploadState === 'uploading' && renderUploading()}
        {uploadState === 'success' && renderSuccess()}
        {uploadState === 'partial' && renderPartial()}
        {uploadState === 'error' && renderError()}
      </CardContent>
    </Card>
  )
}

export default UploadSuccess
