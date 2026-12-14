<script setup lang="ts">
import { RouterView } from 'vue-router'
import AppHeader from './AppHeader.vue'
import BottomTabs from './BottomTabs.vue'
import ToastArea from './ToastArea.vue'
</script>

<template>
  <div class="min-h-dvh text-ink">
    <AppHeader />
    <!-- Bottom padding on phones clears the floating tab bar. -->
    <main class="px-4 pt-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:px-14 md:pt-0 md:pb-14">
      <RouterView />
    </main>
    <BottomTabs />
    <ToastArea />
  </div>
</template>
