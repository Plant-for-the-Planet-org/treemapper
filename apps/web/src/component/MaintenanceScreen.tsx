"use client";

import Image from 'next/image';
import { motion } from 'framer-motion';
import { Wrench } from 'lucide-react';

// Static import so the image is bundled and works in production (e.g. Heroku).
// Replace src/assets/maintenance.png with your full-size image (e.g. from public/maintenance.png).
import maintenanceImage from '@/assets/maintenance.png';

export default function MaintenanceScreen() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <Image
        src={maintenanceImage}
        alt=""
        fill
        className="object-cover"
        priority
      />
      <div className="absolute inset-0 bg-black/40" />
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="relative text-center max-w-md w-full mx-4"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20 text-white mx-auto mb-6">
          <Wrench size={32} />
        </div>

        <h1 className="text-2xl font-bold text-white mb-3">
          Scheduled Maintenance
        </h1>

        <p className="text-white/80 leading-relaxed">
          The dashboard is down for a short while as we carry out maintenance.
          We will be back soon. Thank you for your patience.
        </p>
      </motion.div>
    </div>
  );
}
