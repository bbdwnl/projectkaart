<script setup lang="ts">
const { melding, kies } = useToast()
</script>

<template>
  <div class="toast-plek" aria-live="polite">
    <Transition name="toast">
      <div v-if="melding" :key="melding.id" class="toast" :class="melding.soort" role="status">
        <i /><span>{{ melding.tekst }}</span>
        <button v-if="melding.actie" type="button" class="toast-actie" @click="kies">{{ melding.actie.naam }}</button>
      </div>
    </Transition>
  </div>
</template>
