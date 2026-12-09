'use client'

import React, { useState, useEffect, useRef } from 'react'
import { CheckCircle, XCircle, ArrowLeft, RefreshCw, FileText, Mail, ExternalLink } from 'lucide-react'
import ForestBulkLoader from './ForestBulkLoader'
import { createBulkIntervention } from '@shared-core/fetchApi/api.fetch'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { failureReason, track } from '@/lib/analytics/client'

// One id per row, kept for as long as the same validated data is on screen.
// The server uses it as the intervention uid, so a retry or a remount sends
// the same ids and an already saved row is refused instead of saved twice.
const clientIdsFor = new WeakMap<object, string[]>()

type RowResult = { passed: number; failed: { uid: string; error: string }[] }

const UploadSuccess = ({ validatedData, selectedProject, selectedSite, onBack, onStartOver, accessToken }: any) => {
  const [uploadState, setUploadState] = useState<'uploading' | 'success' | 'partial' | 'error'>('uploading')
  const [errorMessage, setErrorMessage] = useState('')
  const [result, setResult] = useState<RowResult>({ passed: 0, failed: [] })
  // Guards the automatic start: StrictMode mounts twice in development, and
  // two uploads in flight would race each other.
  const inFlight = useRef(false)
  const started = useRef(false)

  // 16 random bytes as hex, trimmed to 24 chars. Uses the Web Crypto API rather
  // than Node's crypto module, since this runs in the browser.
  const generateUid = (prefix: string) => {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return `${prefix}_${hex.substring(0, 24)}`
  }

  // Parse a DD/MM/YYYY string into a Date. JS `new Date('DD/MM/YYYY')` reads
  // slashes as US (MM/DD), so build from explicit parts to keep day-first input.
  const parseDMY = (dateStr: string) => {
    const [day, month, year] = String(dateStr).split('/').map(Number)
    return new Date(year, month - 1, day)
  }

  const latLongToGeoJSON = (latitude: any, longitude: any) => {
    const lat = parseFloat(latitude)
    const lng = parseFloat(longitude)
    if (isNaN(lat) || isNaN(lng)) return null
    if (lat < -90 || lat > 90) return null
    if (lng < -180 || lng > 180) return null
    return { type: 'Point', coordinates: [lng, lat] }
  }

  const transformSpecies = (d: any[]) =>
    d.map((record) => ({
      clientId: generateUid('spc'),
      speciesName: record.name,
      isUnknown: true,
      otherSpeciesName: record.name,
      count: record.count,
      createdAt: new Date(),
      updatedAt: new Date(),
    }))

  const clientIds = (() => {
    let ids = clientIdsFor.get(validatedData)
    if (!ids || ids.length !== validatedData.length) {
      ids = validatedData.map(() => generateUid('inv'))
      clientIdsFor.set(validatedData, ids as string[])
    }
    return ids as string[]
  })()

  const transformDataForUpload = (data: any[]) =>
    data.map((record, index) => {
      const interventionType = record.TYPE !== 'single' ? 'multi-tree-registration' : 'single-tree-registration'
      const payload: any = {
        clientId: clientIds[index],
        type: interventionType,
        plantProject: selectedProject.id,
        interventionStartDate: parseDMY(record['PLANTATION START DATE']),
        interventionEndDate: parseDMY(record['PLANTATION END DATE']),
        geometry: latLongToGeoJSON(record['LATITUDE'], record['LONGITUDE']),
        treesPlanted: record['TREES PLANTED'],
        species: transformSpecies(record['SPECIES_DATA']),
        height: record['AVERAGE PLANT HEIGHT'],
        width: record['AVERAGE PLANT WIDTH'],
        tag: record['TAG'],
        metadata: {
          locationName: record['LOCATION NAME'],
          personName: record['PERSON NAME'],
          id: record['ID'],
          designation: record['DESIGNATION'],
          averageHeight: record['AVERAGE PLANT HEIGHT'],
          averageWidth: record['AVERAGE PLANT WIDTH'],
          tag: record['TAG'],
        },
      }
      if (selectedSite && selectedSite.id) payload.plantProjectSite = selectedSite.id
      return payload
    })

  // Rows still to send: everything at first, then only what failed. A row
  // the server reports as already uploaded counts as saved.
  const pendingIds = useRef<Set<string> | null>(null)

  const uploadData = async () => {
    if (inFlight.current) return
    inFlight.current = true
    try {
      setUploadState('uploading')
      const all = transformDataForUpload(validatedData)
      const data = pendingIds.current ? all.filter((row) => pendingIds.current!.has(row.clientId)) : all
      const response = await createBulkIntervention(accessToken, data, selectedProject.id)
      if (response.statusCode !== 200 && response.statusCode !== 201) {
        // The server's own words (row cap, permissions) beat a generic line.
        throw new Error(response.message || 'Failed to upload data. Please try again.')
      }
      const body = response.data ?? {}
      const reported: { uid: string; error: string }[] = body.failedInterventionUid ?? []
      const failed = reported.filter((f) => f.error !== 'already_uploaded')
      const savedNow = data.length - failed.length
      setResult((prev) => ({ passed: (pendingIds.current ? prev.passed : 0) + savedNow, failed }))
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
    const index = clientIds.indexOf(uid)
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
              onClick={() => (window.location.href = `/project/${selectedProject?.uid}/intervention`)}
              className="px-0 hover:bg-transparent text-primary hover:text-primary/80"
            >
              <ExternalLink size={14} className="mr-1.5" />
              Go to interventions
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <Button onClick={() => (window.location.href = `/project/${selectedProject?.uid}/intervention`)}>Go to intervention</Button>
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
        <Button variant="outline" onClick={() => (window.location.href = `/project/${selectedProject?.uid}/intervention`)}>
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
          <SummaryRow label="Project" value={selectedProject.projectName} tone="destructive" />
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
