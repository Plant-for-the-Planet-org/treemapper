'use client'

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { ScreenOne } from './components/screenOne';
import { ScreenTwo } from './components/screenTwo';
import { JoinProjectCard } from './components/joinProjectCard';
import type { DomainJoinMatch } from '@/lib/domainJoin';
import Spinner from '@/component/Spinner';
import { toast } from 'react-toastify'
import { startOnboarding, getDomainJoinMatch, joinProjectByDomain } from '@shared-core/fetchApi/api.fetch';
import { useToken } from '@/context/useTokenContext'
import { useRouter, useSearchParams } from 'next/navigation';
import { useUserStore } from '@shared-core/store/useUserStore';
import { failureReason, track } from '@/lib/analytics/client';
import type { AnalyticsEventProps, ProjectPurpose } from '@/lib/analytics/events';

const PLAN_PURPOSE: Record<string, ProjectPurpose> = {
  public: 'planet_platform',
  private: 'private_use',
  trial: 'trying_it_out',
};

const Onboarding = () => {
  const [currentScreen, setCurrentScreen] = useState(1);
  const [loading, setLoading] = useState(false)
  const submitting = useRef(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  // Additional-project flow lands here as /onboard?flow=add-project.
  const forProject = searchParams.get('flow') === 'add-project'
  // Existing users have already completed the profile survey during their first
  // project setup, so skip it. primaryProjectUid is set once that happens.
  const isExistingUser = !!useUserStore(state => state.user)?.primaryProjectUid

  const [screenOneData, setScreenOneData] = useState({
    projectName: '',
    selectedPlan: ''
  });
  const { accessToken } = useToken()

  // Join by email domain. A new user whose email is on a domain a project has
  // claimed (and a superadmin approved) is offered that project before the
  // "create your own" flow. The server decides who qualifies; `undefined` means
  // the check has not come back yet, `null` means there is nothing to offer.
  const [domainMatch, setDomainMatch] = useState<DomainJoinMatch | null | undefined>(forProject ? null : undefined)
  const [skippedJoin, setSkippedJoin] = useState(false)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)

  useEffect(() => {
    if (forProject || !accessToken) return
    let cancelled = false
    getDomainJoinMatch(accessToken)
      .then(res => {
        if (cancelled) return
        setDomainMatch(res?.statusCode === 200 ? res.data?.match ?? null : null)
      })
      .catch(() => { if (!cancelled) setDomainMatch(null) })
    return () => { cancelled = true }
  }, [forProject, accessToken])

  // N1 is about a new person's first day; the add-project flow reuses this
  // page and is not counted.
  const stepDone = (props: AnalyticsEventProps['onboarding_step_completed']) => {
    if (!forProject) track('onboarding_step_completed', props)
  }

  const handleJoinByDomain = async () => {
    if (!domainMatch) return
    setJoining(true)
    setJoinError(null)
    try {
      const res = await joinProjectByDomain(accessToken, domainMatch.projectUid)
      if (res?.statusCode === 200) {
        stepDone({ step: 'join_offer' })
        track('invite_accepted', { role: res.data?.projectRole ?? 'contributor', via: 'domain' })
        // A full load, so the dashboard bootstrap reads the user's new primary
        // project and workspace instead of routing back here.
        window.location.replace(`/project/${domainMatch.projectUid}/overview`)
        return
      }
      setJoinError(res?.message || 'Could not join the project. Please try again.')
    } catch {
      setJoinError('Could not join the project. Please try again.')
    }
    setJoining(false)
  }

  // Screen one ends here for the private plan (on to the survey) and in
  // setupProject for the others (straight to setup).
  const handleScreenOneNext = (data) => {
    stepDone({ step: 'project_setup', plan: PLAN_PURPOSE[data.selectedPlan] });
    setScreenOneData(data);
    setCurrentScreen(2);
  };

  const handleScreenTwoNext = (surveyData) => {
    stepDone({
      step: 'about_you',
      skipped: !surveyData?.organizationName && !surveyData?.role && !surveyData?.primaryGoal,
    });
    const completeData = {
      ...screenOneData,
      ...surveyData
    };
    handleOnboardingComplete(completeData);
  };

  const handleBack = () => {
    setCurrentScreen(1);
  };

  const handleOnboardingComplete = async (allData) => {
    const projectType = allData.selectedPlan === 'trial'
      ? 'development'
      : allData.selectedPlan === 'public'
        ? 'platform'
        : 'private';

    // Additional-project flow: skip first-time onboarding (which creates a
    // project and repoints the user's primary project). The project form is
    // the single creation path here. First-time users never see that form:
    // onboarding is their single creation path.
    if (forProject) {
      const query = new URLSearchParams({ name: allData.projectName, type: projectType })
      window.location.replace(`/create-project?${query}`)
      return
    }

    // Each request makes a project, so a second click must not send another.
    if (submitting.current) return
    submitting.current = true
    setLoading(true)
    try {
      const payload = {
        projectName: allData.projectName,
        devMode: allData.selectedPlan === 'trial',
        forestCloud: allData.selectedPlan === 'public',
        organizationName: allData.organizationName || '',
        role: allData.role || '',
        primaryGoal: allData.primaryGoal || '',
        requestedDemo: Boolean(allData.wantsDemo && allData.requestedDemo),
      };

      payload.skip = payload.organizationName === '' &&
        payload.role === '' &&
        payload.primaryGoal === '';

      const resp = await startOnboarding(accessToken, payload)
      if (resp.statusCode !== 200 && resp.statusCode !== 201) {
        track('project_create_failed', { reason: failureReason(resp), flow: 'onboarding' })
        throw ''
      }
      stepDone({ step: 'done', plan: PLAN_PURPOSE[allData.selectedPlan] })
      track('project_created', { purpose: PLAN_PURPOSE[allData.selectedPlan] ?? 'private_use', flow: 'onboarding' })
      // Onboarding has already created the project and made it the user's
      // primary one, so go straight to it. Sending the user on to
      // /create-project here made a second project with the same name.
      // A full load, so the dashboard bootstrap reads the new primary project.
      window.location.replace('/')
    } catch (error) {
      // A failed response was recorded above, before the throw; this is the
      // request itself failing.
      if (error !== '') track('project_create_failed', { reason: failureReason(error), flow: 'onboarding' })
      toast.error("Something went wrong")
      submitting.current = false
      setLoading(false)
    }

  };
  return (
    <div className="min-h-full bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl">
        {domainMatch === undefined ? (
          <div className="flex justify-center py-24"><Spinner /></div>
        ) : (
        <AnimatePresence mode="wait">
          {domainMatch && !skippedJoin && (
            <JoinProjectCard
              key="join"
              match={domainMatch}
              joining={joining}
              error={joinError}
              onJoin={handleJoinByDomain}
              onSkip={() => {
                stepDone({ step: 'join_offer', skipped: true })
                setSkippedJoin(true)
              }}
            />
          )}
          {(!domainMatch || skippedJoin) && currentScreen === 1 && (
            <ScreenOne
              key="screen1"
              initialData={screenOneData}
              onNext={handleScreenOneNext}
              setupProject={(data) => {
                stepDone({ step: 'project_setup', plan: PLAN_PURPOSE[data?.selectedPlan] })
                return handleOnboardingComplete(data)
              }}
              forProject={forProject}
              isExistingUser={isExistingUser}
              loading={loading}
            />
          )}
          {(!domainMatch || skippedJoin) && currentScreen === 2 && (
            <ScreenTwo
              key="screen2"
              onNext={handleScreenTwoNext}
              onBack={handleBack}
              loading={loading}
            />
          )}
        </AnimatePresence>
        )}
      </div>
    </div>
  );
};

// Screen One Component


// Screen Two Component

export default Onboarding;